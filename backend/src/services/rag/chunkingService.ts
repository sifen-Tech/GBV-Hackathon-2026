import {
  extractSemanticConcepts,
  normalizeText,
  RagCategory,
} from "./languageService";

export type ChunkTopic =
  | "medical"
  | "psychological"
  | "legal"
  | "safety"
  | "multi_need"
  | "general_support";

export interface TextChunk {
  chunkIndex: number;
  content: string;
  normalizedContent: string;
  sectionTitle: string;
  topic: ChunkTopic;
  category: RagCategory;
  charCount: number;
  tokenEstimate: number;
  pageNumber?: number | null;
  pageEnd?: number | null;
}

export interface ChunkingOptions {
  /** Target max tokens per chunk (~400-600 tokens => ~1600-2400 chars). */
  maxTokens?: number;
  /** Overlap tokens between split slices of the SAME section (~50-80 tokens). */
  overlapTokens?: number;
  /** Optional explicit character ceiling override (used by unit tests/callers). */
  chunkSize?: number;
  /** Optional explicit character overlap override. */
  chunkOverlap?: number;
  /** Document-level category fallback when a section is generic. */
  defaultCategory?: RagCategory;
  /** Optional extracted pages (e.g. from PDF) to preserve page number metadata per chunk. */
  pages?: Array<{ pageNumber: number; text: string }>;
}

// ~4 chars/token approximation for multilingual Latin + Ethiopic scripts
const CHARS_PER_TOKEN = 4;
const DEFAULT_MAX_TOKENS = Number(process.env.RAG_CHUNK_TOKENS) || 500; // 400-600 target
const DEFAULT_OVERLAP_TOKENS = Number(process.env.RAG_CHUNK_OVERLAP_TOKENS) || 65; // 50-80 target

interface ParsedBlock {
  kind: "heading" | "section_inline" | "paragraph";
  heading?: string;
  text: string;
  pageNumber?: number | null;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?።።?!])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Classifies a paragraph/section into a focused topic so unrelated sections
 * (e.g., Medical, Psychological, Legal, Multi-Need) are never merged together.
 */
export function classifyChunkTopic(
  text: string,
  sectionTitle = "",
  fallbackCategory: RagCategory = "general_support",
): { topic: ChunkTopic; category: RagCategory } {
  const combined = `${sectionTitle}\n${text}`.trim();
  const titleLower = sectionTitle.toLowerCase();
  const textLower = combined.toLowerCase();

  // Explicit multi-need / coordinated care sections
  const hasExplicitMultiNeed =
    /\b(multiple support|multiple needs|combined support|all three|comprehensive support|medical,\s*psychological,?\s*(?:and|&)\s*legal)\b/i.test(
      textLower,
    );

  const { advisorSignals, immediateDangerSignals, conceptIds } =
    extractSemanticConcepts(combined);

  // Boost explicit heading signals so topic headings stay authoritative
  const weighted = {
    medical:
      advisorSignals.medical +
      (/(medical|health|clinic|injury|injuries|doctor|hospital|ሕክምና|yaala|fayyaa|ሕክምናዊ)/i.test(
        titleLower,
      )
        ? 4
        : 0),
    psychological:
      advisorSignals.psychological +
      (/(psycholog|counsel|trauma|mental|emotion|anxiety|distress|ሥነ-?ልቦና|ስነ-?ልቦና|xiinsammuu)/i.test(
        titleLower,
      )
        ? 4
        : 0),
    legal:
      advisorSignals.legal +
      (/(legal|law|rights|justice|police|court|protect|ሕግ|seera|mirga)/i.test(
        titleLower,
      )
        ? 4
        : 0),
  };

  const activeSpecifics = (["medical", "psychological", "legal"] as const).filter(
    (k) => weighted[k] >= 2,
  );

  if (hasExplicitMultiNeed || activeSpecifics.length >= 2) {
    return { topic: "multi_need", category: "safety" };
  }

  const ranked = (["medical", "psychological", "legal"] as const)
    .map((k) => ({ k, score: weighted[k] }))
    .sort((a, b) => b.score - a.score);

  if (ranked[0].score > 0 && ranked[0].score > ranked[1].score) {
    return { topic: ranked[0].k, category: ranked[0].k };
  }

  if (
    immediateDangerSignals > 0 ||
    conceptIds.includes("shelter_safety_planning")
  ) {
    return { topic: "safety", category: "safety" };
  }

  if (ranked[0].score > 0) {
    return { topic: ranked[0].k, category: ranked[0].k };
  }

  return {
    topic: fallbackCategory === "general_support" ? "general_support" : fallbackCategory,
    category: fallbackCategory,
  };
}

/**
 * Parses normalized document text into headings, inline colon-labeled sections
 * (e.g., "Medical Support: ..."), and body paragraphs.
 */
function parseDocumentBlocks(rawNormalized: string): ParsedBlock[] {
  const rawParagraphs = rawNormalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  // If the file uses single newlines between colon-labeled sections or headings,
  // refine multi-line blocks without splitting normal wrapped sentences.
  const refinedParagraphs: string[] = [];
  for (const para of rawParagraphs) {
    const lines = para
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length <= 1) {
      refinedParagraphs.push(para);
      continue;
    }

    let buffer: string[] = [];
    for (const line of lines) {
      const isMarkdownHeading = /^#{1,4}\s+\S/.test(line);
      const isNumberedHeading =
        /^(?:\d{1,2}[.)]|[IVX]{1,4}\.)\s+[A-Z\u1200-\u137F].{2,75}$/.test(
          line,
        ) && !/[.!?]$/.test(line);
      const isColonSection =
        /^[^:\n]{2,65}:\s+\S/.test(line) &&
        !/^https?:/i.test(line);

      if ((isMarkdownHeading || isNumberedHeading || isColonSection) && buffer.length > 0) {
        refinedParagraphs.push(buffer.join("\n"));
        buffer = [line];
      } else {
        buffer.push(line);
      }
    }
    if (buffer.length > 0) {
      refinedParagraphs.push(buffer.join("\n"));
    }
  }

  const blocks: ParsedBlock[] = [];
  for (const block of refinedParagraphs) {
    // Markdown heading (# Title or ## Heading)
    const mdMatch = block.match(/^#{1,4}\s+(.+)$/);
    if (mdMatch) {
      blocks.push({
        kind: "heading",
        heading: mdMatch[1].trim(),
        text: mdMatch[1].trim(),
      });
      continue;
    }

    // Standalone numbered/short title heading without trailing sentence punctuation
    if (
      !block.includes("\n") &&
      block.length <= 85 &&
      !/[.!?።]$/.test(block) &&
      !block.includes(":") &&
      (/^(?:\d{1,2}[.)]|[IVX]{1,4}\.)\s+/.test(block) ||
        block.split(/\s+/).length <= 8)
    ) {
      blocks.push({
        kind: "heading",
        heading: block.replace(/^(?:\d{1,2}[.)]|[IVX]{1,4}\.)\s+/, "").trim(),
        text: block.trim(),
      });
      continue;
    }

    // Inline labeled section such as "Medical Support: Survivors of..."
    const colonMatch = block.match(/^([^:\n]{2,65}):\s+([\s\S]+)$/);
    if (colonMatch && !/^https?$/i.test(colonMatch[1].trim())) {
      blocks.push({
        kind: "section_inline",
        heading: colonMatch[1].trim(),
        text: block,
      });
      continue;
    }

    blocks.push({
      kind: "paragraph",
      text: block,
    });
  }

  return blocks;
}

function splitLongSectionWithOverlap(
  bodyText: string,
  sectionTitle: string,
  maxChars: number,
  overlapChars: number,
): string[] {
  const sentences = splitSentences(bodyText);
  if (sentences.length <= 1 && bodyText.length <= maxChars) {
    return [bodyText];
  }

  const slices: string[] = [];
  let current = "";
  const headerPrefix =
    sectionTitle && !bodyText.toLowerCase().startsWith(sectionTitle.toLowerCase())
      ? `${sectionTitle}: `
      : "";

  const effectiveLimit = Math.max(400, maxChars - headerPrefix.length);

  for (const sentence of sentences) {
    if (sentence.length > effectiveLimit) {
      if (current.trim()) {
        slices.push(`${headerPrefix}${current.trim()}`.trim());
        current = "";
      }
      // Fallback hard split for unusually long single sentences
      let start = 0;
      while (start < sentence.length) {
        const end = Math.min(sentence.length, start + effectiveLimit);
        slices.push(`${headerPrefix}${sentence.slice(start, end).trim()}`.trim());
        if (end >= sentence.length) break;
        start = Math.max(start + 1, end - overlapChars);
      }
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > effectiveLimit && current.trim()) {
      slices.push(`${headerPrefix}${current.trim()}`.trim());

      // Carry 50-80 tokens (~overlapChars) of trailing context into next slice of SAME section
      const tail = current.slice(-overlapChars).trim();
      const spaceIdx = tail.indexOf(" ");
      const cleanTail =
        overlapChars > 0 && spaceIdx > 0 ? tail.slice(spaceIdx + 1).trim() : tail;
      current = cleanTail ? `${cleanTail} ${sentence}` : sentence;
    } else {
      current = candidate;
    }
  }

  if (current.trim()) {
    slices.push(`${headerPrefix}${current.trim()}`.trim());
  }

  return slices.filter(Boolean);
}

/**
 * Splits normalized document text into topic-coherent, heading-aware chunks.
 * Targets ~400-600 tokens per chunk with ~50-80 tokens overlap only inside long sections,
 * and never merges distinct topics (e.g., Medical vs Psychological vs Legal) into one chunk.
 */
export function createSemanticChunks(
  rawText: string,
  options: ChunkingOptions = {},
): TextChunk[] {
  const normalized = normalizeText(rawText);
  if (!normalized) return [];

  const maxTokens = Math.min(600, Math.max(400, options.maxTokens ?? DEFAULT_MAX_TOKENS));
  const overlapTokens = Math.min(
    80,
    Math.max(50, options.overlapTokens ?? DEFAULT_OVERLAP_TOKENS),
  );
  const maxChars =
    typeof options.chunkSize === "number" && options.chunkSize > 0
      ? options.chunkSize
      : maxTokens * CHARS_PER_TOKEN; // 1600-2400 chars (~400-600 tokens)
  const overlapChars =
    typeof options.chunkOverlap === "number" && options.chunkOverlap >= 0
      ? Math.min(options.chunkOverlap, Math.floor(maxChars / 2))
      : overlapTokens * CHARS_PER_TOKEN; // 200-320 chars (~50-80 tokens)
  const defaultCategory = options.defaultCategory ?? "general_support";

  const blocks: ParsedBlock[] =
    Array.isArray(options.pages) && options.pages.length > 0
      ? options.pages.flatMap((page) => {
          const cleanedPage = normalizeText(page.text || "");
          if (!cleanedPage) return [];
          return parseDocumentBlocks(cleanedPage).map((b) => ({
            ...b,
            pageNumber: page.pageNumber,
          }));
        })
      : parseDocumentBlocks(normalized);

  interface SectionGroup {
    sectionTitle: string;
    paragraphs: string[];
    topic: ChunkTopic;
    category: RagCategory;
    pageStart: number | null;
    pageEnd: number | null;
  }

  const groups: SectionGroup[] = [];
  let activeHeading = "";

  for (const block of blocks) {
    if (block.kind === "heading") {
      activeHeading = block.heading || "";
      continue;
    }

    const sectionTitle =
      block.kind === "section_inline"
        ? block.heading || activeHeading
        : activeHeading;

    const { topic, category } = classifyChunkTopic(
      block.text,
      sectionTitle,
      defaultCategory,
    );

    const blockPage = block.pageNumber ?? null;
    const last = groups[groups.length - 1];
    const isNewInlineSection = block.kind === "section_inline";

    const sameHeading =
      last &&
      !isNewInlineSection &&
      last.sectionTitle === sectionTitle;

    // Only merge consecutive paragraphs if they share section title AND do not cross into a different specific topic
    const specificConflict =
      last &&
      topic !== "general_support" &&
      last.topic !== "general_support" &&
      topic !== last.topic;

    if (
      last &&
      sameHeading &&
      !specificConflict &&
      `${last.paragraphs.join("\n\n")}\n\n${block.text}`.length <= maxChars
    ) {
      last.paragraphs.push(block.text);
      if (blockPage !== null) {
        last.pageStart =
          last.pageStart !== null ? Math.min(last.pageStart, blockPage) : blockPage;
        last.pageEnd =
          last.pageEnd !== null ? Math.max(last.pageEnd, blockPage) : blockPage;
      }
      if (last.topic === "general_support" && topic !== "general_support") {
        last.topic = topic;
        last.category = category;
      }
    } else {
      groups.push({
        sectionTitle,
        paragraphs: [block.text],
        topic,
        category,
        pageStart: blockPage,
        pageEnd: blockPage,
      });
    }
  }

  // Fallback if everything was heading-only lines with no body blocks
  if (groups.length === 0) {
    const { topic, category } = classifyChunkTopic(
      normalized,
      "",
      defaultCategory,
    );
    const firstPage = options.pages?.[0]?.pageNumber ?? null;
    const lastPage =
      options.pages && options.pages.length > 0
        ? options.pages[options.pages.length - 1].pageNumber
        : firstPage;
    groups.push({
      sectionTitle: "",
      paragraphs: [normalized],
      topic,
      category,
      pageStart: firstPage,
      pageEnd: lastPage,
    });
  }

  const finalChunks: TextChunk[] = [];
  const seenContentKeys = new Set<string>();

  for (const group of groups) {
    const body = group.paragraphs.join("\n\n").trim();
    if (!body) continue;

    const fullSection =
      group.sectionTitle &&
      !body.toLowerCase().startsWith(group.sectionTitle.toLowerCase())
        ? `${group.sectionTitle}\n${body}`
        : body;

    const pieces =
      fullSection.length <= maxChars
        ? [fullSection]
        : splitLongSectionWithOverlap(
            body,
            group.sectionTitle,
            maxChars,
            overlapChars,
          );

    for (let pieceIdx = 0; pieceIdx < pieces.length; pieceIdx++) {
      const piece = pieces[pieceIdx];
      const cleanPiece = piece.trim();
      const dedupeKey = cleanPiece.toLowerCase().replace(/\s+/g, " ");
      if (!cleanPiece || seenContentKeys.has(dedupeKey)) {
        continue;
      }
      seenContentKeys.add(dedupeKey);

      const { topic, category } = classifyChunkTopic(
        cleanPiece,
        group.sectionTitle,
        group.category,
      );

      let slicePageNumber = group.pageStart;
      if (
        group.pageStart !== null &&
        group.pageEnd !== null &&
        group.pageEnd > group.pageStart &&
        pieces.length > 1
      ) {
        const ratio = pieceIdx / Math.max(1, pieces.length - 1);
        slicePageNumber = Math.round(
          group.pageStart + ratio * (group.pageEnd - group.pageStart),
        );
      }

      finalChunks.push({
        chunkIndex: finalChunks.length,
        content: cleanPiece,
        normalizedContent: cleanPiece.toLowerCase(),
        sectionTitle: group.sectionTitle || "",
        topic,
        category,
        charCount: cleanPiece.length,
        tokenEstimate: Math.max(1, Math.ceil(cleanPiece.length / CHARS_PER_TOKEN)),
        pageNumber: slicePageNumber,
        pageEnd: pieces.length === 1 ? group.pageEnd : slicePageNumber,
      });
    }
  }

  return finalChunks;
}
