import {
  AdvisorType,
  extractSemanticConcepts,
  isVagueHelpRequest,
  LANGUAGE_LABELS,
  LOCALIZED_STRINGS,
  RagLanguage,
} from "./languageService";
import {
  RetrievedChunk,
  detectConflictingSources,
  detectPartialCoverage,
} from "./ragRetrievalService";
import { LlmRecommendationSignal } from "./advisorRecommendationService";
import { minimizePiiForExternalLlm } from "./piiMinimizationService";

const DEFAULT_ADDIS_API_URL =
  "https://api.addisassistant.com/api/v1/chat_generate";

export interface GeneratedRagOutcome {
  answer: string;
  translatedQuery: string | null;
  insufficientDocumentation: boolean;
  partialCoverage: boolean;
  conflictingInformation: boolean;
  immediateDanger: boolean;
  needsClarification: boolean;
  clarifyingQuestion: string | null;
  llmRecommendations: LlmRecommendationSignal[];
  provider: "addis_ai" | "grounded_fallback";
}

function getAddisEndpoint(): string {
  const configured = process.env.ADDIS_API_URL?.trim() || DEFAULT_ADDIS_API_URL;
  const parsed = new URL(configured);
  const isLocalTestHost =
    parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !isLocalTestHost) {
    throw new Error("ADDIS_API_URL must use HTTPS.");
  }
  return parsed.toString();
}

async function callAddisAiChatGenerate(params: {
  prompt: string;
  targetLanguage: RagLanguage;
  conversationHistory?: Array<{ role: "user" | "assistant"; content: string }>;
  system?: string;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<string> {
  const apiKey = process.env.ADDIS_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("ADDIS_API_KEY is not configured.");
  }

  const endpoint = getAddisEndpoint();
  const timeoutMs = Number(process.env.ADDIS_TIMEOUT_MS) || 15000;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      prompt: params.prompt,
      target_language: params.targetLanguage,
      ...(params.system ? { system: params.system } : {}),
      ...(params.conversationHistory && params.conversationHistory.length > 0
        ? { conversation_history: params.conversationHistory }
        : {}),
      generation_config: {
        temperature: params.temperature ?? 0.2,
        maxOutputTokens: params.maxOutputTokens ?? 700,
      },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    throw new Error(`Addis AI HTTP ${response.status}`);
  }

  const json = (await response.json()) as Record<string, any>;
  const text =
    (typeof json?.response_text === "string" && json.response_text) ||
    (typeof json?.choices?.[0]?.message?.content === "string" &&
      json.choices[0].message.content) ||
    "";

  return text.trim();
}

function parseJsonObject(raw: string): Record<string, any> | null {
  try {
    const trimmed = raw.trim();
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const jsonText = fenceMatch ? fenceMatch[1].trim() : trimmed;
    return JSON.parse(jsonText);
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Translates non-English queries into concise English search terms when ADDIS_API_KEY is available
 * so vector retrieval stays strong across Afaan Oromo, Amharic, Tigrigna, and English docs.
 * Minimizes PII before calling Addis AI; never falls back to Gemini/OpenAI/Anthropic.
 */
export async function translateQueryForCrossLingualRetrieval(
  query: string,
  sourceLanguage: RagLanguage,
): Promise<string | null> {
  const key = process.env.ADDIS_API_KEY?.trim();
  if (!key || sourceLanguage === "en") return null;

  try {
    const minimizedQuery = minimizePiiForExternalLlm(query);
    if (!minimizedQuery) return null;

    const prompt = `Translate the following ${LANGUAGE_LABELS[sourceLanguage]} support request into concise English search keywords/sentences. Preserve medical, legal, psychological, and safety terms accurately. Return ONLY the English text.\n\nText: ${minimizedQuery}`;
    const translated = await callAddisAiChatGenerate({
      prompt,
      targetLanguage: "en",
      temperature: 0.1,
      maxOutputTokens: 200,
    });
    return translated || null;
  } catch (err) {
    console.warn(
      "Cross-lingual query translation fallback:",
      err instanceof Error ? err.message : "Addis AI unavailable",
    );
    return null;
  }
}

const SYNTHESIS_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "have", "has", "had", "can", "could", "would", "should", "may", "might",
  "who", "what", "when", "where", "why", "how", "will", "not", "but", "after",
  "before", "into", "about", "your", "you", "they", "their", "them", "she",
  "her", "his", "him", "our", "its", "feel", "need", "needs", "want", "get",
  "receive", "help", "support", "advisor", "advisors", "survivor", "survivors",
]);

function stripChunkBoilerplate(raw: string): string {
  return raw
    .replace(/^#{1,4}\s+[^\n]+\n?/gm, "")
    .replace(
      /^(?:medical support|psychological support|legal support|multiple support needs|safety support)\s*:\s*/i,
      "",
    )
    .replace(/recommended advisors?\s*:\s*[^.\n]+\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getPrimaryNeedsFromQuery(userMessage: string): AdvisorType[] {
  const { advisorSignals } = extractSemanticConcepts(userMessage);
  return (["medical", "psychological", "legal"] as AdvisorType[])
    .filter((t) => advisorSignals[t] > 0)
    .sort((a, b) => advisorSignals[b] - advisorSignals[a]);
}

function distillRelevantGuidance(
  userMessage: string,
  retrievedChunks: RetrievedChunk[],
  primaryNeeds: AdvisorType[],
): string {
  const queryTokens = userMessage
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter((t) => t.length >= 3 && !SYNTHESIS_STOPWORDS.has(t));

  const singleNeed = primaryNeeds.length === 1 ? primaryNeeds[0] : null;
  const candidateSentences: Array<{ text: string; rank: number }> = [];
  const seen = new Set<string>();

  for (const chunk of retrievedChunks.slice(0, 3)) {
    const cleaned = stripChunkBoilerplate(chunk.content);
    if (!cleaned) continue;

    const sentences = cleaned
      .split(/(?<=[.!?።])\s+/u)
      .map((s) => s.trim())
      .filter((s) => s.length >= 12);

    for (const sentence of sentences) {
      const normKey = sentence.toLowerCase().replace(/\s+/g, " ");
      if (seen.has(normKey)) continue;
      seen.add(normKey);

      const sConcepts = extractSemanticConcepts(sentence);
      // Skip sentences dedicated strictly to an unrelated specialty when the user asked about a single need
      if (singleNeed) {
        const otherNeeds = (["medical", "psychological", "legal"] as AdvisorType[]).filter(
          (t) => t !== singleNeed && sConcepts.advisorSignals[t] > 0,
        );
        if (
          otherNeeds.length > 0 &&
          sConcepts.advisorSignals[singleNeed] === 0
        ) {
          continue;
        }
      }

      const lower = sentence.toLowerCase();
      let tokenHits = 0;
      for (const tok of queryTokens) {
        if (lower.includes(tok)) tokenHits += 1;
      }

      const conceptBoost = primaryNeeds.reduce(
        (acc, need) => acc + (sConcepts.advisorSignals[need] > 0 ? 0.35 : 0),
        0,
      );

      candidateSentences.push({
        text: sentence,
        rank: chunk.score + tokenHits * 0.15 + conceptBoost,
      });
    }
  }

  candidateSentences.sort((a, b) => b.rank - a.rank);

  const selected: string[] = [];
  let totalLen = 0;
  for (const item of candidateSentences) {
    if (selected.length >= 3) break;
    if (totalLen > 0 && totalLen + item.text.length > 360) break;
    selected.push(item.text);
    totalLen += item.text.length;
  }

  return selected.join(" ").trim();
}

const EMPATHETIC_OPENERS: Record<
  RagLanguage,
  Record<AdvisorType | "multi" | "general", string>
> = {
  en: {
    medical:
      "I am sorry you are dealing with physical injuries or health concerns after what you experienced.",
    psychological:
      "I hear how difficult this feels right now, and you do not have to carry this stress or anxiety alone.",
    legal:
      "I understand you want clear information about your legal rights and protection options.",
    multi:
      "Thank you for reaching out—getting coordinated medical, emotional, and legal support can help you take safe steps at your own pace.",
    general:
      "Thank you for reaching out to SafeLink. Here is what our verified support guidance covers for your situation:",
  },
  am: {
    medical: "ከደረሰብዎ ጉዳት ወይም የጤና ችግር በኋላ ይህን ማለፍዎ በጣም ያሳዝናል፤ ተገቢ የሕክምና እርዳታ ማግኘት ቅድሚያ ሊሰጠው ይገባል።",
    psychological: "አሁን የሚሰማዎት ጭንቀትና ስሜታዊ ጫና ከባድ እንደሆነ እረዳለሁ፤ ይህን ሁሉ ብቻዎን መሸከም የለብዎትም።",
    legal: "ስለ ሕጋዊ መብቶችዎ እና የጥበቃ አማራጮች ግልጽ መረጃ ማግኘት አስፈላጊ ነው።",
    multi: "ስለደረሰብዎ ሁኔታ በመናገርዎ እናመሰግናለን፤ የሕክምና፣ የሥነ-ልቦና እና የሕግ ድጋፍን በተቀናጀ መንገድ ማግኘት ይችላሉ።",
    general: "SafeLinkን ስለተገናኙ እናመሰግናለን። በተረጋገጡ መመሪያዎቻችን መሠረት የሚከተለው ድጋፍ አለ፦",
  },
  om: {
    medical: "Miidhaa qaamaa ykn yaaddoo fayyaa kana keessa darbuu keessaniif gadda; kunuunsa yaalaa argachuun dursa qaba.",
    psychological: "Dhiphinni fi haalli miiraa isinitti dhagahamaa jiru ulfaataa ta'uu ni hubanna; kophaa keessan hin jirtan.",
    legal: "Waa'ee mirga seeraa fi filannoowwan eegumsaa keessanii odeeffannoo ifa ta'e argachuun barbaachisaadha.",
    multi: "Waan isin mudate qooduu keessaniif galatoomaa; deeggarsa yaalaa, xiinsammuu fi seeraa qindoominaan argachuu dandeessu.",
    general: "SafeLink qunnamuu keessaniif galatoomaa. Qajeelfama mirkanaa'e irratti hundaa'uun deeggarsi kun ni jira:",
  },
  ti: {
    medical: "ድሕሪ ዘጋጠመኩም ኣካላዊ መጉዳእቲ ወይ ናይ ጥዕና ጸገም ነዚ ምሕላፍኩም የሕዝን፤ ግቡእ ሕክምናዊ ክንክን ምርካብ ቀዳምነት ኣለዎ።",
    psychological: "ሕጂ ዝስምዓኩም ዘሎ ጭንቀትን ስምዒታዊ ጸቕጥን ከቢድ ምዃኑ ይርድኣኒ እዩ፤ ነዚ በይንኹም ክትጾርዎ የብልኩምን።",
    legal: "ብዛዕባ ሕጋዊ መሰላትኩምን ናይ ሓለዋ ኣማራጺታትኩምን ንጹር ሓበሬታ ምርካብ ኣገዳሲ እዩ።",
    multi: "ኩነታትኩም ብምክፋልኩም የቐንየልና፤ ሕክምናዊ፣ ስነ-ልቦናዊን ሕጋዊን ደገፍ ብዝተወሃሃደ መንገዲ ክትረኽቡ ትኽእሉ ኢኹም።",
    general: "ናብ SafeLink ብምምጻእኩም የቐንየልና። ብመሰረት ዝተረጋገጸ መምርሒና እዚ ዝስዕብ ደገፍ ኣሎ፦",
  },
};

function buildSynthesizedFallbackReply(params: {
  userMessage: string;
  preferredLanguage: RagLanguage;
  retrievedChunks: RetrievedChunk[];
  hasConflict: boolean;
  partialInfo: { isPartial: boolean; uncoveredNeeds: AdvisorType[] };
  immediateDanger: boolean;
}): string {
  const {
    userMessage,
    preferredLanguage,
    retrievedChunks,
    hasConflict,
    partialInfo,
    immediateDanger,
  } = params;
  const langStrings = LOCALIZED_STRINGS[preferredLanguage];
  const primaryNeeds = getPrimaryNeedsFromQuery(userMessage);

  // Determine the clearest need key from user query or top retrieved chunk
  let openerKey: AdvisorType | "multi" | "general" = "general";
  if (primaryNeeds.length >= 2) {
    openerKey = "multi";
  } else if (primaryNeeds.length === 1) {
    openerKey = primaryNeeds[0];
  } else if (
    retrievedChunks[0] &&
    (retrievedChunks[0].category === "medical" ||
      retrievedChunks[0].category === "psychological" ||
      retrievedChunks[0].category === "legal")
  ) {
    openerKey = retrievedChunks[0].category;
  }

  const opener = EMPATHETIC_OPENERS[preferredLanguage][openerKey];
  const distilled = distillRelevantGuidance(
    userMessage,
    retrievedChunks,
    primaryNeeds,
  );

  const sections: string[] = [];

  // Section 1: Understanding Your Situation
  sections.push(`**${langStrings.sections.understanding}**\n${opener}`);

  // Section 2: Relevant Information (strictly grounded + conflict/partial notes + general guidance disclaimer)
  const infoParts: string[] = [];
  if (distilled) {
    infoParts.push(`${langStrings.groundedIntro} ${distilled}`);
  }
  if (hasConflict) {
    infoParts.push(langStrings.conflictingDocsNotice);
  }
  if (partialInfo.isPartial && partialInfo.uncoveredNeeds.length > 0) {
    const uncoveredLabels = partialInfo.uncoveredNeeds
      .map((n) => langStrings.advisorTitles[n])
      .join(", ");
    infoParts.push(langStrings.partialCoverageNotice(uncoveredLabels));
  }
  if (
    openerKey === "medical" ||
    openerKey === "legal" ||
    openerKey === "multi"
  ) {
    infoParts.push(langStrings.generalGuidanceDisclaimer);
  }

  if (infoParts.length > 0) {
    sections.push(`**${langStrings.sections.relevantInfo}**\n${infoParts.join("\n\n")}`);
  }

  // Section 3: Recommended Next Steps (connect to appropriate human specialist)
  const advisorStep = (() => {
    if (
      openerKey === "medical" ||
      openerKey === "psychological" ||
      openerKey === "legal"
    ) {
      const title = langStrings.advisorTitles[openerKey];
      const reason = langStrings.advisorDefaultReasons[openerKey];
      return preferredLanguage === "en"
        ? `Consider connecting with a SafeLink ${title}—they ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`
        : `${title}: ${reason}`;
    }
    if (openerKey === "multi" || hasConflict || partialInfo.isPartial) {
      return langStrings.recommendationHeader;
    }
    return "";
  })();

  if (advisorStep) {
    sections.push(`**${langStrings.sections.nextSteps}**\n${advisorStep}`);
  }

  // Section 4: Important Safety Information (ONLY when safety/urgent situation applies)
  if (immediateDanger) {
    sections.push(`**${langStrings.sections.safetyInfo}**\n${langStrings.urgentGuidance}`);
  }

  return sections.join("\n\n");
}

export async function generateGroundedRagResponse(params: {
  userMessage: string;
  preferredLanguage: RagLanguage;
  detectedLanguage: RagLanguage;
  historyMessages: Array<{ sender: string; text: string }>;
  retrievedChunks: RetrievedChunk[];
}): Promise<GeneratedRagOutcome> {
  const {
    userMessage,
    preferredLanguage,
    historyMessages,
    retrievedChunks,
  } = params;

  const langStrings = LOCALIZED_STRINGS[preferredLanguage];
  const concepts = extractSemanticConcepts(userMessage);
  const heuristicDanger = concepts.immediateDangerSignals > 0;

  if (!heuristicDanger && isVagueHelpRequest(userMessage)) {
    return {
      answer: langStrings.vagueHelpResponse,
      translatedQuery: null,
      insufficientDocumentation: false,
      partialCoverage: false,
      conflictingInformation: false,
      immediateDanger: false,
      needsClarification: true,
      clarifyingQuestion: langStrings.vagueHelpResponse,
      llmRecommendations: [],
      provider: "grounded_fallback",
    };
  }

  const minThreshold = Number(process.env.RAG_MIN_SCORE) || 0.34;
  const hasStrongDocs =
    retrievedChunks.length > 0 && retrievedChunks[0].score >= minThreshold;
  const conflictCheck = hasStrongDocs
    ? detectConflictingSources(retrievedChunks)
    : { hasConflict: false, conflictDetail: null };
  const partialCheck = hasStrongDocs
    ? detectPartialCoverage(userMessage, retrievedChunks)
    : { isPartial: false, uncoveredNeeds: [] };

  const addisKey = process.env.ADDIS_API_KEY?.trim();

  if (addisKey) {
    try {
      const contextBlock =
        hasStrongDocs
          ? retrievedChunks
              .map(
                (c, i) =>
                  `[Source ${i + 1}] Title: "${c.documentTitle}"${c.sectionTitle ? ` | Section: "${c.sectionTitle}"` : ""}${c.pageNumber ? ` | Page: ${c.pageNumber}` : ""} | Topic: ${c.topic || c.category} | Language: ${c.language} | Relevance: ${c.score}\n${c.content}`,
              )
              .join("\n\n---\n\n")
          : "NO APPROVED DOCUMENTATION MATCHED THE QUERY.";

      const minimizedMessage = minimizePiiForExternalLlm(userMessage);
      const minimizedHistory = historyMessages.slice(-6).map((m) => ({
        role: (m.sender === "user" ? "user" : "assistant") as "user" | "assistant",
        content: minimizePiiForExternalLlm(m.text),
      }));

      const historyBlock = minimizedHistory
        .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
        .join("\n");

      const systemInstruction = `You are SafeLink's General AI Advisor Assistant (NOT a human professional).
Strict rules:
1. Respond ENTIRELY in ${LANGUAGE_LABELS[preferredLanguage]} (code: ${preferredLanguage}). Never default to English when the user writes in another supported language.
2. Be empathetic, trauma-informed, non-judgmental, clear, and concise for mobile/small screens.
3. For substantive guidance (when relevant), organize the response cleanly using short Markdown headings localized in ${LANGUAGE_LABELS[preferredLanguage]} ONLY for sections that genuinely apply (do NOT force every section into every reply):
   - "${langStrings.sections.understanding}"
   - "${langStrings.sections.relevantInfo}"
   - "${langStrings.sections.nextSteps}"
   - "${langStrings.sections.safetyInfo}" (ONLY include if there is immediate danger, self-harm risk, or urgent medical/safety timeframe)
4. Ground every factual claim strictly in the Approved Documentation Excerpts below in your own natural phrasing. Distinguish general informational guidance from professional medical, legal, or mental health advice.
5. NEVER invent facts, procedures, diagnoses, hotlines, or legal/medical rules. NEVER diagnose or claim to be a human doctor, lawyer, or psychologist.
6. Distinguish carefully between:
   (a) Vague/general help requests ("Can I get help?", "I need help", "I have a problem", opening greetings): respond warmly in 2-3 sentences without forced section headings; ask what kind of help they need; remind them not to share personal identifying information; do NOT assume needs or recommend any advisor; set "needs_clarification": true, "insufficient_documentation": false, "partial_coverage": false, "conflicting_sources": false, "recommended_advisors": [].
   (b) Out-of-scope / missing documentation: state transparently that SafeLink has no verified documentation covering that topic, do NOT fabricate an answer, set "insufficient_documentation": true.
   (c) Partial documentation coverage: share ONLY the part clearly supported by the excerpts, state transparently what part is not covered in verified documents, and set "partial_coverage": true.
   (d) Conflicting information across sources: acknowledge the difference transparently without guessing which rule is right, recommend connecting with a human advisor, and set "conflicting_sources": true.
7. SafeLink has ONLY THREE human advisors: "legal", "psychological", "medical". Recommend ONLY the advisor(s) genuinely relevant to the user's explained situation, or multiple advisors when appropriate.
8. If immediate physical danger or self-harm risk is indicated, set immediate_danger=true and include urgent safety guidance WITHOUT claiming SafeLink has contacted emergency services.
9. Return strictly valid JSON with keys:
{
  "answer": "well-structured natural response in ${preferredLanguage}",
  "insufficient_documentation": boolean,
  "partial_coverage": boolean,
  "conflicting_sources": boolean,
  "immediate_danger": boolean,
  "needs_clarification": boolean,
  "clarifying_question": "string or null",
  "recommended_advisors": [
    { "advisor_type": "legal" | "psychological" | "medical", "confidence": 0.0-1.0, "reason": "short explanation in ${preferredLanguage}" }
  ]
}`;

      const prompt = `${systemInstruction}

Conversation history:
${historyBlock || "(none)"}

User message:
${minimizedMessage}

Approved Documentation Excerpts:
${contextBlock}`;

      const text = await callAddisAiChatGenerate({
        prompt,
        targetLanguage: preferredLanguage,
        conversationHistory: minimizedHistory,
        system: systemInstruction,
        temperature: 0.2,
        maxOutputTokens: 700,
      });

      const parsed = parseJsonObject(text);

      if (parsed && typeof parsed.answer === "string" && parsed.answer.trim()) {
        const llmRecs: LlmRecommendationSignal[] = Array.isArray(
          parsed.recommended_advisors,
        )
          ? parsed.recommended_advisors
              .filter(
                (r: any) =>
                  r &&
                  ["legal", "psychological", "medical"].includes(
                    r.advisor_type,
                  ),
              )
              .map((r: any) => ({
                advisor_type: r.advisor_type as AdvisorType,
                confidence:
                  typeof r.confidence === "number" ? r.confidence : 0.6,
                reason: typeof r.reason === "string" ? r.reason : undefined,
              }))
          : [];

        const immediateDanger = Boolean(
          parsed.immediate_danger || heuristicDanger,
        );
        let finalAnswer = parsed.answer.trim();
        if (
          immediateDanger &&
          !finalAnswer.includes(langStrings.urgentGuidance.slice(0, 20))
        ) {
          finalAnswer = `${langStrings.urgentGuidance}\n\n${finalAnswer}`;
        }

        const isClarifyingVagueTurn =
          Boolean(parsed.needs_clarification) &&
          parsed.insufficient_documentation === false &&
          llmRecs.length === 0 &&
          !immediateDanger;

        return {
          answer: finalAnswer,
          translatedQuery: null,
          insufficientDocumentation: isClarifyingVagueTurn
            ? false
            : Boolean(parsed.insufficient_documentation || !hasStrongDocs),
          partialCoverage:
            !isClarifyingVagueTurn &&
            Boolean(parsed.partial_coverage || partialCheck.isPartial),
          conflictingInformation:
            !isClarifyingVagueTurn &&
            Boolean(parsed.conflicting_sources || conflictCheck.hasConflict),
          immediateDanger,
          needsClarification: Boolean(parsed.needs_clarification),
          clarifyingQuestion:
            typeof parsed.clarifying_question === "string"
              ? parsed.clarifying_question
              : null,
          llmRecommendations: isClarifyingVagueTurn ? [] : llmRecs,
          provider: "addis_ai",
        };
      }

      // If Addis AI responded with plain text (non-JSON) AND strong docs matched, use grounded response
      if (text && hasStrongDocs && !text.startsWith("{")) {
        const finalAnswer = heuristicDanger
          ? `${langStrings.urgentGuidance}\n\n${text}`
          : text;
        return {
          answer: finalAnswer,
          translatedQuery: null,
          insufficientDocumentation: false,
          partialCoverage: partialCheck.isPartial,
          conflictingInformation: conflictCheck.hasConflict,
          immediateDanger: heuristicDanger,
          needsClarification: false,
          clarifyingQuestion: null,
          llmRecommendations: [],
          provider: "addis_ai",
        };
      }
    } catch (err) {
      console.warn(
        "Addis AI generation failed, using safe grounded fallback:",
        err instanceof Error ? err.message : "Addis AI error",
      );
    }
  }

  // Deterministic, natural synthesized fallback grounded strictly in retrieved chunks
  if (!hasStrongDocs) {
    const fallbackParts: string[] = [];
    if (heuristicDanger) {
      fallbackParts.push(`**${langStrings.sections.safetyInfo}**\n${langStrings.urgentGuidance}`);
    }
    fallbackParts.push(langStrings.insufficientDocs);
    return {
      answer: fallbackParts.join("\n\n"),
      translatedQuery: null,
      insufficientDocumentation: true,
      partialCoverage: false,
      conflictingInformation: false,
      immediateDanger: heuristicDanger,
      needsClarification: false,
      clarifyingQuestion: null,
      llmRecommendations: [],
      provider: "grounded_fallback",
    };
  }

  return {
    answer: buildSynthesizedFallbackReply({
      userMessage,
      preferredLanguage,
      retrievedChunks,
      hasConflict: conflictCheck.hasConflict,
      partialInfo: partialCheck,
      immediateDanger: heuristicDanger,
    }),
    translatedQuery: null,
    insufficientDocumentation: false,
    partialCoverage: partialCheck.isPartial,
    conflictingInformation: conflictCheck.hasConflict,
    immediateDanger: heuristicDanger,
    needsClarification: false,
    clarifyingQuestion: null,
    llmRecommendations: [],
    provider: "grounded_fallback",
  };
}
