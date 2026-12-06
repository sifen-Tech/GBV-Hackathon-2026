import RagChunk from "../../models/RagChunk";
import RagDocument from "../../models/RagDocument";
import {
  cosineSimilarity,
  generateEmbeddings,
  generateQueryEmbeddingForModel,
  getActiveEmbeddingConfig,
} from "./embeddingService";
import {
  AdvisorType,
  extractSemanticConcepts,
  normalizeText,
  RagCategory,
  RagLanguage,
} from "./languageService";

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  sectionTitle: string;
  topic: string;
  content: string;
  language: RagLanguage;
  category: RagCategory;
  chunkIndex: number;
  pageNumber?: number | null;
  pageEnd?: number | null;
  score: number;
  vectorScore: number;
  lexicalScore: number;
}

export interface RetrievalOptions {
  query: string;
  translatedQuery?: string | null;
  categoryFilter?: RagCategory | "all";
  languageFilter?: RagLanguage | "all";
  topK?: number;
  minScore?: number;
}

const DEFAULT_TOP_K = Number(process.env.RAG_TOP_K) || 3;
const DEFAULT_MIN_SCORE = Number(process.env.RAG_MIN_SCORE) || 0.34;

const RETRIEVAL_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "have", "has", "had", "can", "could", "would", "should", "may", "might",
  "who", "what", "when", "where", "why", "how", "will", "not", "but", "after",
  "before", "into", "about", "your", "you", "they", "their", "them", "she",
  "her", "his", "him", "our", "its", "feel", "need", "needs", "want", "get",
  "receive", "help", "support", "advisor", "advisors", "recommended",
  "recommend", "experiencing", "experience", "someone", "anyone", "please",
  "tell", "know",
]);

function computeLexicalAndConceptOverlap(
  directQuery: string,
  expandedTerms: string[],
  chunkNormalizedContent: string,
  chunkTitle: string,
  sectionTitle: string,
): number {
  const haystack = `${chunkTitle.toLowerCase()} ${sectionTitle.toLowerCase()} ${chunkNormalizedContent}`;
  const queryTokens = normalizeText(directQuery)
    .toLowerCase()
    .split(/[^\p{L}\p{N}']+/u)
    .filter((t) => t.length >= 2 && !RETRIEVAL_STOPWORDS.has(t));

  let directHits = 0;
  const uniqueQueryTokens = Array.from(new Set(queryTokens));
  for (const token of uniqueQueryTokens) {
    if (haystack.includes(token)) {
      directHits += 1;
    }
  }
  const directRatio =
    uniqueQueryTokens.length > 0 ? directHits / uniqueQueryTokens.length : 0;

  let conceptHits = 0;
  for (const term of expandedTerms) {
    if (haystack.includes(term.toLowerCase())) {
      conceptHits += 1;
    }
  }
  const conceptRatio =
    expandedTerms.length > 0
      ? Math.min(1, conceptHits / Math.min(4, expandedTerms.length))
      : 0;

  // Topic/heading bonus if query tokens directly match section title
  let headingBonus = 0;
  if (sectionTitle) {
    const secLower = sectionTitle.toLowerCase();
    for (const token of uniqueQueryTokens) {
      if (secLower.includes(token)) {
        headingBonus = 0.12;
        break;
      }
    }
  }

  return Math.min(1, directRatio * 0.62 + conceptRatio * 0.38 + headingBonus);
}

function getExplicitSingleIntentAdvisor(
  advisorSignals: Record<AdvisorType, number>,
): AdvisorType | null {
  const active = (["medical", "psychological", "legal"] as AdvisorType[]).filter(
    (k) => advisorSignals[k] > 0,
  );
  return active.length === 1 ? active[0] : null;
}

function selectRelevantTopK(
  candidates: RetrievedChunk[],
  advisorSignals: Record<AdvisorType, number>,
  topK: number,
  minScore: number,
): RetrievedChunk[] {
  const singleIntent = getExplicitSingleIntentAdvisor(advisorSignals);
  const aboveMin = candidates
    .filter((c) => c.score >= minScore)
    .sort((a, b) => {
      if (singleIntent) {
        const aMatch =
          a.category === singleIntent || a.topic === singleIntent ? 0.1 : 0;
        const bMatch =
          b.category === singleIntent || b.topic === singleIntent ? 0.1 : 0;
        if (b.score + bMatch !== a.score + aMatch) {
          return b.score + bMatch - (a.score + aMatch);
        }
      }
      return b.score - a.score;
    });

  if (aboveMin.length === 0) return [];

  const topScore = aboveMin[0].score;
  const topChunkMatchesIntent =
    singleIntent &&
    (aboveMin[0].category === singleIntent || aboveMin[0].topic === singleIntent);

  const filtered = aboveMin.filter((chunk, index) => {
    if (index === 0) return true;

    // General relative quality floor so weak tails aren't appended when top match is strong
    if (chunk.score < topScore * 0.55) {
      return false;
    }

    // When the question clearly targets a single specialty and we already found strong
    // matching documentation for it, avoid pulling unrelated single-topic or broad catch-all sections
    if (singleIntent && topChunkMatchesIntent) {
      const isSameTopic =
        chunk.category === singleIntent || chunk.topic === singleIntent;
      if (!isSameTopic && chunk.score < topScore * 0.78) {
        return false;
      }
    }

    return true;
  });

  return filtered.slice(0, topK);
}

/**
 * Shared RAG retrieval across all approved and active documentation.
 * Cross-lingual: retrieves documents regardless of language unless languageFilter is explicitly set.
 */
export async function retrieveRelevantChunks(
  options: RetrievalOptions,
): Promise<RetrievedChunk[]> {
  const topK = Math.max(1, options.topK ?? DEFAULT_TOP_K);
  const minScore = options.minScore ?? DEFAULT_MIN_SCORE;

  const cleanQuery = normalizeText(options.query);
  if (!cleanQuery) return [];

  // 1. Enforce strict approval & active gating from RagDocument
  const docFilter: Record<string, unknown> = {
    approved: true,
    active: true,
    status: "ready",
  };
  if (options.categoryFilter && options.categoryFilter !== "all") {
    docFilter.category = options.categoryFilter;
  }
  if (options.languageFilter && options.languageFilter !== "all") {
    docFilter.language = options.languageFilter;
  }

  const eligibleDocs = await RagDocument.find(docFilter)
    .select("_id title category language")
    .lean();

  if (eligibleDocs.length === 0) {
    return [];
  }

  const eligibleDocIds = eligibleDocs.map((d) => d._id);
  const docMetaMap = new Map(
    eligibleDocs.map((d) => [String(d._id), d]),
  );

  // Build query representation for embedding + direct lexical matching
  const concepts = extractSemanticConcepts(cleanQuery);
  const directQueryText = [cleanQuery, options.translatedQuery || ""]
    .filter(Boolean)
    .join(" ");
  const embeddingQuery = [
    directQueryText,
    concepts.expandedQueryTerms.slice(0, 12).join(" "),
  ]
    .filter(Boolean)
    .join(" ");

  const activeEmbedConfig = getActiveEmbeddingConfig();

  // 2. Optional MongoDB Atlas Vector Search fast-path if configured
  const vectorIndexName = process.env.MONGODB_VECTOR_INDEX?.trim();
  if (vectorIndexName) {
    try {
      const { embeddings } = await generateEmbeddings([embeddingQuery], "query");
      const queryVec = embeddings[0];
      if (queryVec?.length) {
        const atlasResults = await RagChunk.aggregate([
          {
            $vectorSearch: {
              index: vectorIndexName,
              path: "embedding",
              queryVector: queryVec,
              numCandidates: Math.max(40, topK * 10),
              limit: Math.max(8, topK * 3),
              filter: {
                approved: true,
                active: true,
              },
            },
          },
          {
            $addFields: {
              vectorScore: { $meta: "vectorSearchScore" },
            },
          },
        ]);

        const rankedAtlas: RetrievedChunk[] = atlasResults
          .filter((c: any) => docMetaMap.has(String(c.documentId)))
          .map((c: any) => {
            const sectionTitle = String(
              c.sectionTitle || c.metadata?.sectionTitle || "",
            );
            const topic = String(c.topic || c.metadata?.topic || c.category || "");
            const lexicalScore = computeLexicalAndConceptOverlap(
              directQueryText,
              concepts.expandedQueryTerms,
              c.normalizedContent || String(c.content || "").toLowerCase(),
              c.documentTitle || "",
              sectionTitle,
            );
            const vectorScore = Number(c.vectorScore ?? 0);
            const score = Number(
              (vectorScore * 0.78 + lexicalScore * 0.22).toFixed(4),
            );
            return {
              chunkId: String(c._id),
              documentId: String(c.documentId),
              documentTitle: c.documentTitle,
              sectionTitle,
              topic,
              content: c.content,
              language: c.language,
              category: c.category,
              chunkIndex: c.chunkIndex,
              pageNumber: c.metadata?.pageNumber ?? null,
              pageEnd: c.metadata?.pageEnd ?? null,
              score,
              vectorScore: Number(vectorScore.toFixed(4)),
              lexicalScore: Number(lexicalScore.toFixed(4)),
            };
          });

        const selectedAtlas = selectRelevantTopK(
          rankedAtlas,
          concepts.advisorSignals,
          topK,
          minScore,
        );
        if (selectedAtlas.length > 0) {
          return selectedAtlas;
        }
      }
    } catch (atlasErr) {
      console.warn(
        "Atlas $vectorSearch unavailable, falling back to in-DB cosine retrieval:",
        atlasErr instanceof Error ? atlasErr.message : atlasErr,
      );
    }
  }

  // 3. Standard in-DB vector cosine + hybrid concept/lexical retrieval
  const candidateChunks = await RagChunk.find({
    documentId: { $in: eligibleDocIds },
    approved: true,
    active: true,
  }).lean();

  if (candidateChunks.length === 0) {
    return [];
  }

  // Group chunks by embeddingModel so queries match each chunk's vector space cleanly
  const modelsUsed = Array.from(
    new Set(
      candidateChunks.map((c: any) =>
        String(c.embeddingModel || activeEmbedConfig.model),
      ),
    ),
  );

  const queryVecByModel = new Map<string, number[]>();
  for (const modelName of modelsUsed) {
    const res = await generateQueryEmbeddingForModel(embeddingQuery, modelName);
    queryVecByModel.set(modelName, res.embedding);
  }

  const scored: RetrievedChunk[] = [];
  for (const chunk of candidateChunks as any[]) {
    const modelName = String(chunk.embeddingModel || activeEmbedConfig.model);
    const queryVec = queryVecByModel.get(modelName) ?? [];
    const vectorScore =
      Array.isArray(chunk.embedding) && chunk.embedding.length === queryVec.length
        ? Math.max(0, cosineSimilarity(queryVec, chunk.embedding))
        : 0;

    const sectionTitle = String(
      chunk.sectionTitle || chunk.metadata?.sectionTitle || "",
    );
    const topic = String(
      chunk.topic || chunk.metadata?.topic || chunk.category || "",
    );

    const lexicalScore = computeLexicalAndConceptOverlap(
      directQueryText,
      concepts.expandedQueryTerms,
      chunk.normalizedContent || String(chunk.content || "").toLowerCase(),
      chunk.documentTitle || "",
      sectionTitle,
    );

    const score = Number((vectorScore * 0.78 + lexicalScore * 0.22).toFixed(4));
    scored.push({
      chunkId: String(chunk._id),
      documentId: String(chunk.documentId),
      documentTitle: chunk.documentTitle,
      sectionTitle,
      topic,
      content: chunk.content,
      language: chunk.language,
      category: chunk.category,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.metadata?.pageNumber ?? null,
      pageEnd: chunk.metadata?.pageEnd ?? null,
      score,
      vectorScore: Number(vectorScore.toFixed(4)),
      lexicalScore: Number(lexicalScore.toFixed(4)),
    });
  }

  return selectRelevantTopK(scored, concepts.advisorSignals, topK, minScore);
}

/**
 * Detects conflicting factual/procedural statements across retrieved chunks
 * from distinct documents/sections covering the same topic.
 */
export function detectConflictingSources(chunks: RetrievedChunk[]): {
  hasConflict: boolean;
  conflictDetail: string | null;
} {
  if (chunks.length < 2) {
    return { hasConflict: false, conflictDetail: null };
  }

  const timeUnitRegex =
    /\b(\d{1,3})\s*(hour|hours|hr|hrs|day|days|week|weeks|ሰዓት|ቀን|ቀናት|sa'aa|guyyaa)\b/giu;
  const costFreeRegex =
    /\b(free of charge|free|no cost|without fee|at no fee|ነጻ|ነፃ|bilisa)\b/i;
  const costPaidRegex =
    /\b(fee is required|must pay|requires payment|paid service|charge a fee|service fee|ክፍያ አለው|kaffaltii)\b/i;
  const mandatoryRegex =
    /\b(mandatory|must report|required to report|must obtain|always required|ግዴታ)\b/i;
  const optionalRegex =
    /\b(not required|optional|never forced|need not report|no requirement to report|ግዴታ አይደለም|dirqama miti)\b/i;

  for (let i = 0; i < chunks.length; i++) {
    for (let j = i + 1; j < chunks.length; j++) {
      const a = chunks[i];
      const b = chunks[j];
      if (a.documentId === b.documentId) continue;

      const sameTopic =
        a.category === b.category ||
        (a.topic && b.topic && a.topic === b.topic);
      if (!sameTopic) continue;

      const aText = a.content.toLowerCase();
      const bText = b.content.toLowerCase();

      // 1. Conflicting timeframes for same domain (e.g., 48 hours vs 72 hours)
      const aTimes = Array.from(aText.matchAll(timeUnitRegex)).map(
        (m) => `${m[1]} ${m[2].replace(/s$/, "")}`,
      );
      const bTimes = Array.from(bText.matchAll(timeUnitRegex)).map(
        (m) => `${m[1]} ${m[2].replace(/s$/, "")}`,
      );
      if (aTimes.length > 0 && bTimes.length > 0) {
        const bSet = new Set(bTimes);
        const mismatch = aTimes.find((t) => !bSet.has(t));
        if (mismatch) {
          return {
            hasConflict: true,
            conflictDetail: `"${a.documentTitle}" and "${b.documentTitle}" mention different timeframes (${mismatch} vs ${bTimes[0]}).`,
          };
        }
      }

      // 2. Cost contradiction (free vs fee required)
      if (
        (costFreeRegex.test(aText) && costPaidRegex.test(bText)) ||
        (costPaidRegex.test(aText) && costFreeRegex.test(bText))
      ) {
        return {
          hasConflict: true,
          conflictDetail: `"${a.documentTitle}" and "${b.documentTitle}" state differing fee/cost requirements.`,
        };
      }

      // 3. Reporting / procedural requirement contradiction (mandatory vs optional)
      if (
        (mandatoryRegex.test(aText) && optionalRegex.test(bText)) ||
        (optionalRegex.test(aText) && mandatoryRegex.test(bText))
      ) {
        return {
          hasConflict: true,
          conflictDetail: `"${a.documentTitle}" and "${b.documentTitle}" differ on whether a step is mandatory or optional.`,
        };
      }
    }
  }

  return { hasConflict: false, conflictDetail: null };
}

/**
 * Checks whether the user asked about multiple distinct needs/topics where retrieved
 * approved chunks only cover part of the request.
 */
export function detectPartialCoverage(
  userMessage: string,
  chunks: RetrievedChunk[],
): {
  isPartial: boolean;
  uncoveredNeeds: AdvisorType[];
} {
  if (chunks.length === 0) {
    return { isPartial: false, uncoveredNeeds: [] };
  }

  const queryConcepts = extractSemanticConcepts(userMessage);
  const requestedNeeds = (["medical", "psychological", "legal"] as AdvisorType[]).filter(
    (need) => queryConcepts.advisorSignals[need] > 0,
  );

  if (requestedNeeds.length < 2) {
    return { isPartial: false, uncoveredNeeds: [] };
  }

  const coveredNeeds = new Set<AdvisorType>();
  for (const chunk of chunks) {
    if (
      chunk.category === "medical" ||
      chunk.category === "psychological" ||
      chunk.category === "legal"
    ) {
      coveredNeeds.add(chunk.category);
    }
    const cConcepts = extractSemanticConcepts(chunk.content);
    for (const need of requestedNeeds) {
      const specialtyConceptId =
        need === "legal"
          ? "legal_rights_reporting"
          : need === "medical"
            ? "medical_care_injury"
            : "psychological_trauma_support";
      if (cConcepts.conceptIds.includes(specialtyConceptId)) {
        coveredNeeds.add(need);
      }
    }
  }

  const uncoveredNeeds = requestedNeeds.filter((need) => !coveredNeeds.has(need));
  return {
    isPartial: uncoveredNeeds.length > 0 && coveredNeeds.size > 0,
    uncoveredNeeds,
  };
}
