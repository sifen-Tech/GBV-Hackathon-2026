import fs from "fs/promises";
import path from "path";
import RagChunk from "../../models/RagChunk";
import RagDocument, {
  type IRagDocument,
  type RagCategory,
  type RagFileType,
} from "../../models/RagDocument";
import { createSemanticChunks } from "./chunkingService";
import { extractStructuredFromFile } from "./documentParserService";
import { generateEmbeddings } from "./embeddingService";
import {
  classifyDocumentCategory,
  detectLanguage,
  isSupportedLanguage,
  normalizeText,
} from "./languageService";

const VALID_CATEGORIES: RagCategory[] = [
  "legal",
  "psychological",
  "medical",
  "safety",
  "general_support",
];

export function isValidCategory(category: unknown): category is RagCategory {
  return (
    typeof category === "string" &&
    VALID_CATEGORIES.includes(category as RagCategory)
  );
}

export function resolveFileType(
  originalFileName: string,
  mimeType?: string,
): RagFileType | null {
  const ext = path.extname(originalFileName).toLowerCase();
  if (ext === ".pdf" || mimeType === "application/pdf") return "pdf";
  if (
    ext === ".docx" ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    return "docx";
  }
  if (ext === ".txt" || mimeType === "text/plain") return "txt";
  return null;
}

/**
 * Runs the full 6-step ingestion pipeline for a RagDocument:
 * 1. Extract text
 * 2. Clean and normalize content
 * 3. Identify language and category
 * 4. Split into meaningful chunks
 * 5. Generate multilingual embeddings
 * 6. Store embeddings and metadata in the vector database (RagChunk)
 */
export async function processRagDocument(
  document: IRagDocument,
  options?: {
    requestedLanguage?: string;
    requestedCategory?: string;
  },
): Promise<IRagDocument> {
  document.status = "processing";
  document.errorMessage = null;
  await document.save();

  try {
    // 1 & 2. Extract and normalize text (preserving PDF page metadata when available)
    const extracted = await extractStructuredFromFile(
      document.filePath,
      document.fileType,
    );
    const cleaned = normalizeText(extracted.text);

    // 3. Identify language and category
    const langDetection = detectLanguage(cleaned, document.language);
    const detectedLanguage = langDetection.language;
    const detectedCategory = classifyDocumentCategory(cleaned);

    const reqLang = options?.requestedLanguage;
    const finalLanguage =
      reqLang && reqLang !== "auto" && isSupportedLanguage(reqLang)
        ? reqLang
        : document.languageSource === "manual" &&
            isSupportedLanguage(document.language)
          ? document.language
          : detectedLanguage;

    const reqCat = options?.requestedCategory;
    const finalCategory =
      reqCat && reqCat !== "auto" && isValidCategory(reqCat)
        ? reqCat
        : document.categorySource === "manual" &&
            isValidCategory(document.category)
          ? document.category
          : detectedCategory;

    document.language = finalLanguage;
    document.detectedLanguage = detectedLanguage;
    document.category = finalCategory;
    document.detectedCategory = detectedCategory;
    document.extractedCharCount = cleaned.length;

    // 4. Split into meaningful, topic-coherent chunks
    const chunks = createSemanticChunks(cleaned, {
      defaultCategory: finalCategory,
      pages: extracted.pages,
    });
    if (chunks.length === 0) {
      throw new Error("The document could not be split into meaningful text chunks.");
    }

    // 5. Generate multilingual embeddings (include section heading context when not inline)
    const embedResult = await generateEmbeddings(
      chunks.map((c) =>
        c.sectionTitle &&
        !c.content.toLowerCase().startsWith(c.sectionTitle.toLowerCase())
          ? `${c.sectionTitle}: ${c.content}`
          : c.content,
      ),
      "document",
    );

    // 6. Atomically replace old chunks for this document and store new embeddings + metadata
    await RagChunk.deleteMany({ documentId: document._id });

    await RagChunk.insertMany(
      chunks.map((chunk, idx) => ({
        documentId: document._id,
        documentTitle: document.title,
        content: chunk.content,
        normalizedContent: chunk.normalizedContent,
        language: finalLanguage,
        category:
          chunk.category !== "general_support"
            ? chunk.category
            : finalCategory,
        sectionTitle: chunk.sectionTitle,
        topic: chunk.topic,
        approved: document.approved,
        active: document.active,
        chunkIndex: chunk.chunkIndex,
        charCount: chunk.charCount,
        tokenEstimate: chunk.tokenEstimate,
        embedding: embedResult.embeddings[idx],
        embeddingModel: embedResult.model,
        embeddingDimensions: embedResult.dimensions,
        metadata: {
          fileType: document.fileType,
          originalFileName: document.originalFileName,
          uploadedByAdminId: document.uploadedByAdminId,
          detectedLanguage,
          detectedCategory,
          documentCategory: finalCategory,
          sectionTitle: chunk.sectionTitle,
          topic: chunk.topic,
          pageNumber: chunk.pageNumber ?? null,
          pageEnd: chunk.pageEnd ?? null,
          pageCount: extracted.pageCount ?? null,
        },
      })),
    );

    document.status = "ready";
    document.chunkCount = chunks.length;
    document.embeddingModel = embedResult.model;
    document.lastProcessedAt = new Date();
    document.errorMessage = null;
    await document.save();

    return document;
  } catch (err) {
    document.status = "failed";
    document.errorMessage =
      err instanceof Error ? err.message : "Document processing failed.";
    document.chunkCount = 0;
    await document.save();
    await RagChunk.deleteMany({ documentId: document._id });
    return document;
  }
}

export async function syncChunkMetadataForDocument(
  document: IRagDocument,
): Promise<void> {
  await RagChunk.updateMany(
    { documentId: document._id },
    {
      $set: {
        documentTitle: document.title,
        language: document.language,
        approved: document.approved,
        active: document.active,
        "metadata.documentCategory": document.category,
      },
    },
  );
  // Only update chunk-level category fallback when the chunk had generic topic
  await RagChunk.updateMany(
    { documentId: document._id, topic: "general_support" },
    {
      $set: {
        category: document.category,
      },
    },
  );
}

export async function deleteRagDocumentAndChunks(
  document: IRagDocument,
): Promise<void> {
  await RagChunk.deleteMany({ documentId: document._id });
  if (document.filePath) {
    await fs.unlink(document.filePath).catch(() => {});
  }
  await RagDocument.deleteOne({ _id: document._id });
}
