import { GoogleGenerativeAI } from "@google/generative-ai";
import { VoyageAIClient } from "voyageai";
import {
  DOMAIN_CONCEPTS,
  extractSemanticConcepts,
  normalizeText,
} from "./languageService";

export type EmbeddingProvider = "voyage" | "gemini" | "local_multilingual";

export interface EmbeddingBatchResult {
  embeddings: number[][];
  provider: EmbeddingProvider;
  model: string;
  dimensions: number;
}

const LOCAL_DIM = 384;
const LOCAL_CONCEPT_SLOTS = 96; // first 96 dims reserved for cross-lingual domain concepts
const LOCAL_NGRAM_SLOTS = LOCAL_DIM - LOCAL_CONCEPT_SLOTS;

const EMBEDDING_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "have", "has", "had", "can", "could", "would", "should", "may", "might",
  "who", "what", "when", "where", "why", "how", "will", "not", "but", "after",
  "before", "into", "about", "your", "you", "they", "their", "them", "she",
  "her", "his", "him", "our", "its", "feel", "need", "needs", "want", "get",
  "receive", "help", "support", "advisor", "advisors", "recommended",
  "recommend", "experiencing", "experience",
]);

function fnv1aHash(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function l2Normalize(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

/**
 * Generates a deterministic 384-d dense multilingual embedding combining:
 * 1) Cross-lingual semantic concept projections across en, am, om, ti (word-boundary aware)
 * 2) Stopword-filtered word token + Ethiopic/Latin character 3-gram feature hashing
 */
export function generateLocalMultilingualEmbedding(rawText: string): number[] {
  const vec = new Array<number>(LOCAL_DIM).fill(0);
  const text = normalizeText(rawText).toLowerCase();
  if (!text) return vec;

  // 1. Cross-lingual semantic concept signals (consistent boundary matching across all 4 languages)
  const { conceptIds } = extractSemanticConcepts(text);
  for (const conceptId of conceptIds) {
    const conceptIdx = DOMAIN_CONCEPTS.findIndex((c) => c.id === conceptId);
    if (conceptIdx < 0) continue;

    // Give primary specialty concepts strong weight; keep broad multi-need moderate
    const isSpecificSpecialty =
      conceptId === "legal_rights_reporting" ||
      conceptId === "medical_care_injury" ||
      conceptId === "psychological_trauma_support";
    const weight = isSpecificSpecialty ? 3.0 : 2.1;

    const baseSlot = (conceptIdx * 7) % LOCAL_CONCEPT_SLOTS;
    const altSlot = (conceptIdx * 13 + 31) % LOCAL_CONCEPT_SLOTS;
    vec[baseSlot] += weight;
    vec[altSlot] += weight * 0.7;
  }

  // 2. Stopword-filtered word token + character 3-gram projections
  const tokens = text
    .split(/[^\p{L}\p{N}']+/u)
    .filter((t) => t.length >= 2 && !EMBEDDING_STOPWORDS.has(t));

  for (const token of tokens) {
    const h = fnv1aHash(`w:${token}`);
    const slot = LOCAL_CONCEPT_SLOTS + (h % LOCAL_NGRAM_SLOTS);
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[slot] += sign * 0.85;

    if (token.length >= 4) {
      for (let i = 0; i <= token.length - 3; i++) {
        const tri = token.slice(i, i + 3);
        const th = fnv1aHash(`g3:${tri}`);
        const tSlot = LOCAL_CONCEPT_SLOTS + (th % LOCAL_NGRAM_SLOTS);
        const tSign = (th & 1) === 0 ? 1 : -1;
        vec[tSlot] += tSign * 0.25;
      }
    }
  }

  return l2Normalize(vec);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

export function getActiveEmbeddingConfig(): {
  provider: EmbeddingProvider;
  model: string;
} {
  if (process.env.VOYAGE_API_KEY?.trim()) {
    return {
      provider: "voyage",
      model: process.env.VOYAGE_EMBED_MODEL?.trim() || "voyage-3.5",
    };
  }
  if (process.env.GEMINI_API_KEY?.trim()) {
    return {
      provider: "gemini",
      model: process.env.GEMINI_EMBED_MODEL?.trim() || "text-embedding-004",
    };
  }
  return {
    provider: "local_multilingual",
    model: "local-multilingual-v1",
  };
}

export async function generateEmbeddings(
  texts: string[],
  inputType: "document" | "query" = "document",
): Promise<EmbeddingBatchResult> {
  if (!texts.length) {
    const cfg = getActiveEmbeddingConfig();
    return {
      embeddings: [],
      provider: cfg.provider,
      model: cfg.model,
      dimensions: 0,
    };
  }

  const voyageKey = process.env.VOYAGE_API_KEY?.trim();
  if (voyageKey) {
    const model = process.env.VOYAGE_EMBED_MODEL?.trim() || "voyage-3.5";
    const voyage = new VoyageAIClient({ apiKey: voyageKey });
    const response = await voyage.embed({
      input: texts,
      model,
      inputType,
    });
    const embeddings = response.data
      ?.map((item) => item.embedding)
      .filter((e): e is number[] => Array.isArray(e));

    if (!embeddings || embeddings.length !== texts.length) {
      throw new Error("Voyage AI did not return embeddings for all inputs.");
    }

    return {
      embeddings,
      provider: "voyage",
      model,
      dimensions: embeddings[0]?.length ?? 0,
    };
  }

  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const modelName =
      process.env.GEMINI_EMBED_MODEL?.trim() || "text-embedding-004";
    const genAI = new GoogleGenerativeAI(geminiKey);
    const model = genAI.getGenerativeModel({ model: modelName });
    const embeddings: number[][] = [];
    for (const text of texts) {
      const result = await model.embedContent(text);
      const values = result.embedding?.values;
      if (!Array.isArray(values) || values.length === 0) {
        throw new Error("Gemini embedding API returned empty vector.");
      }
      embeddings.push(values);
    }
    return {
      embeddings,
      provider: "gemini",
      model: modelName,
      dimensions: embeddings[0]?.length ?? 0,
    };
  }

  const embeddings = texts.map((t) => generateLocalMultilingualEmbedding(t));
  return {
    embeddings,
    provider: "local_multilingual",
    model: "local-multilingual-v1",
    dimensions: LOCAL_DIM,
  };
}

/**
 * Generates a query embedding matching a specific target model/dimensions if chunks
 * were indexed with `local-multilingual-v1` or an external model.
 */
export async function generateQueryEmbeddingForModel(
  queryText: string,
  targetModel?: string,
): Promise<{ embedding: number[]; model: string }> {
  if (targetModel === "local-multilingual-v1") {
    return {
      embedding: generateLocalMultilingualEmbedding(queryText),
      model: "local-multilingual-v1",
    };
  }

  const batch = await generateEmbeddings([queryText], "query");
  return {
    embedding: batch.embeddings[0] ?? [],
    model: batch.model,
  };
}
