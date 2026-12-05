import type { AdvisorType } from "../../models/Advisor";
import type { RagLanguage } from "../../models/RagDocument";
import {
  getAdvisorAvailabilitySummary,
  type AdvisorAvailabilityInfo,
} from "../advisorService";
import {
  LOCALIZED_STRINGS,
  extractSemanticConcepts,
  isVagueHelpRequest,
} from "./languageService";
import type { RetrievedChunk } from "./ragRetrievalService";

export interface EnrichedAdvisorRecommendation {
  advisor_type: AdvisorType;
  advisor_title: string;
  category: AdvisorType;
  confidence: number;
  reason: string;
  matched_needs: string[];
  availability: AdvisorAvailabilityInfo;
}

export interface AdvisorRecommendationOutput {
  recommendations: EnrichedAdvisorRecommendation[];
  all_advisors: EnrichedAdvisorRecommendation[];
  uncertain: boolean;
  needs_clarification: boolean;
  clarifying_question: string | null;
  immediate_danger: boolean;
  identified_needs: string[];
}

export interface LlmRecommendationSignal {
  advisor_type: AdvisorType;
  confidence: number;
  reason?: string;
}

const ADVISOR_TYPES: AdvisorType[] = ["legal", "psychological", "medical"];

const NEED_LABELS: Record<RagLanguage, Record<AdvisorType, string>> = {
  en: {
    legal: "Legal rights, reporting, & protection",
    psychological: "Emotional & psychological care",
    medical: "Medical care & health guidance",
  },
  am: {
    legal: "የሕግ መብቶች፣ ሪፖርት እና ጥበቃ",
    psychological: "የስሜትና የሥነ-ልቦና ድጋፍ",
    medical: "የሕክምና እንክብካቤ እና የጤና መመሪያ",
  },
  om: {
    legal: "Mirga seeraa, gabaasuu fi eegumsa",
    psychological: "Deeggarsa miiraa fi xiinsammuu",
    medical: "Kunuunsa yaalaa fi qajeelfama fayyaa",
  },
  ti: {
    legal: "ሕጋዊ መሰላት፣ ምሕባርን ሓለዋን",
    psychological: "ስምዒታዊን ስነ-ልቦናዊን ክንክን",
    medical: "ሕክምናዊ ክንክንን መምርሒ ጥዕናን",
  },
};

export async function recommendAdvisors(params: {
  userMessage: string;
  historyMessages?: Array<{ sender: string; text: string }>;
  retrievedChunks: RetrievedChunk[];
  responseLanguage: RagLanguage;
  llmSignals?: LlmRecommendationSignal[];
  llmImmediateDanger?: boolean;
  llmNeedsClarification?: boolean;
  llmClarifyingQuestion?: string | null;
  availabilityOverride?: Record<AdvisorType, AdvisorAvailabilityInfo>;
}): Promise<AdvisorRecommendationOutput> {
  const {
    userMessage,
    historyMessages = [],
    retrievedChunks,
    responseLanguage,
    llmSignals = [],
    llmImmediateDanger = false,
    llmNeedsClarification = false,
    llmClarifyingQuestion = null,
  } = params;

  const langStrings = LOCALIZED_STRINGS[responseLanguage];
  const combinedText = [
    ...historyMessages.slice(-4).map((m) => m.text),
    userMessage,
  ].join("\n");

  const currentConcepts = extractSemanticConcepts(userMessage);
  const contextConcepts = extractSemanticConcepts(combinedText);

  const scores: Record<AdvisorType, number> = {
    legal: 0,
    psychological: 0,
    medical: 0,
  };
  const docEvidenceTitle: Partial<Record<AdvisorType, string>> = {};

  // 1. Contextual semantic signals (weighted higher for current turn + history context)
  for (const type of ADVISOR_TYPES) {
    const currHits = currentConcepts.advisorSignals[type] || 0;
    const ctxHits = contextConcepts.advisorSignals[type] || 0;
    const semanticScore = Math.min(
      0.75,
      currHits * 0.24 + Math.max(0, ctxHits - currHits) * 0.1,
    );
    scores[type] += semanticScore;
  }

  // 2. Retrieved approved documentation signals (focused category + section context alignment)
  const userHasSpecificSignal = ADVISOR_TYPES.some(
    (t) => currentConcepts.advisorSignals[t] > 0,
  );
  const retrievedSpecificCount = retrievedChunks.filter(
    (c) =>
      c.category === "legal" ||
      c.category === "psychological" ||
      c.category === "medical",
  ).length;

  for (const chunk of retrievedChunks) {
    const docLabel = chunk.sectionTitle
      ? `${chunk.documentTitle} — ${chunk.sectionTitle}`
      : chunk.documentTitle;

    if (
      chunk.category === "legal" ||
      chunk.category === "psychological" ||
      chunk.category === "medical"
    ) {
      const chunkAdvisor = chunk.category as AdvisorType;
      // If user clearly asked about another single specialty, ignore weak mismatched doc noise
      const mismatchWithClearUserIntent =
        userHasSpecificSignal &&
        currentConcepts.advisorSignals[chunkAdvisor] === 0 &&
        chunk.score < 0.65;
      if (!mismatchWithClearUserIntent) {
        const boost = Math.min(0.45, chunk.score * 0.45);
        scores[chunkAdvisor] += boost;
        if (!docEvidenceTitle[chunkAdvisor]) {
          docEvidenceTitle[chunkAdvisor] = docLabel;
        }
      }
    } else {
      // Check semantic concepts inside safety/multi_need/general_support chunks
      const chunkConcepts = extractSemanticConcepts(chunk.content);
      for (const type of ADVISOR_TYPES) {
        if (chunkConcepts.advisorSignals[type] > 0) {
          // Only spread broad chunk signals to advisors relevant to user context
          // (or when the query has no narrow specialty signal and no dedicated specialty chunk matched)
          const alignedWithUser =
            contextConcepts.advisorSignals[type] > 0 ||
            (!userHasSpecificSignal && retrievedSpecificCount === 0);
          if (alignedWithUser) {
            scores[type] += Math.min(0.25, chunk.score * 0.24);
            if (!docEvidenceTitle[type]) {
              docEvidenceTitle[type] = docLabel;
            }
          }
        }
      }
    }
  }

  // 3. Merge LLM semantic recommendations if provided
  const llmReasons: Partial<Record<AdvisorType, string>> = {};
  for (const sig of llmSignals) {
    if (ADVISOR_TYPES.includes(sig.advisor_type)) {
      const clamped = Math.max(0, Math.min(1, sig.confidence));
      scores[sig.advisor_type] = Math.max(
        scores[sig.advisor_type],
        scores[sig.advisor_type] * 0.45 + clamped * 0.7,
      );
      if (sig.reason?.trim()) {
        llmReasons[sig.advisor_type] = sig.reason.trim();
      }
    }
  }

  const immediateDanger =
    llmImmediateDanger || currentConcepts.immediateDangerSignals > 0;

  if (immediateDanger) {
    // Immediate safety situations often require urgent medical + psychological + protective/legal options
    scores.medical = Math.max(scores.medical, 0.72);
    scores.psychological = Math.max(scores.psychological, 0.72);
    scores.legal = Math.max(scores.legal, 0.65);
  }

  const availabilityMap =
    params.availabilityOverride ?? (await getAdvisorAvailabilitySummary());

  const allAdvisors: EnrichedAdvisorRecommendation[] = ADVISOR_TYPES.map(
    (type) => {
      const confidence = Number(Math.min(0.98, scores[type]).toFixed(2));
      const matchedDoc = docEvidenceTitle[type];
      const reason =
        llmReasons[type] ||
        (matchedDoc
          ? langStrings.advisorFromDocReason(type, matchedDoc)
          : langStrings.advisorDefaultReasons[type]);

      return {
        advisor_type: type,
        advisor_title: langStrings.advisorTitles[type],
        category: type,
        confidence,
        reason,
        matched_needs: [NEED_LABELS[responseLanguage][type]],
        availability: availabilityMap[type],
      };
    },
  ).sort((a, b) => b.confidence - a.confidence);

  // Recommend advisors whose confidence passes threshold
  const RECOMMEND_THRESHOLD = 0.28;
  const recommended = allAdvisors.filter(
    (item) => item.confidence >= RECOMMEND_THRESHOLD,
  );

  const topConfidence = allAdvisors[0]?.confidence ?? 0;
  const uncertain =
    recommended.length === 0 ||
    topConfidence < 0.34 ||
    (llmNeedsClarification && topConfidence < 0.65);

  const needsClarification =
    (uncertain || llmNeedsClarification) && !immediateDanger;

  const isVagueUnclearRequest =
    isVagueHelpRequest(userMessage) &&
    recommended.length === 0 &&
    !immediateDanger;

  const clarifyingQuestion = needsClarification
    ? llmClarifyingQuestion?.trim() ||
      (isVagueUnclearRequest
        ? langStrings.vagueHelpResponse
        : langStrings.clarifyingQuestion)
    : null;

  const identifiedNeeds = recommended.map(
    (r) => NEED_LABELS[responseLanguage][r.advisor_type],
  );

  return {
    recommendations: recommended,
    all_advisors: allAdvisors,
    uncertain,
    needs_clarification: needsClarification,
    clarifying_question: clarifyingQuestion,
    immediate_danger: immediateDanger,
    identified_needs: identifiedNeeds,
  };
}
