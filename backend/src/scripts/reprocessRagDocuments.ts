import fs from "node:fs";
import mongoose from "mongoose";
import RagChunk from "../models/RagChunk";
import RagDocument from "../models/RagDocument";
import { processRagDocument } from "../services/rag/ragIngestionService";
import { extractSemanticConcepts, RagLanguage } from "../services/rag/languageService";
import { createSemanticChunks } from "../services/rag/chunkingService";
import { generateEmbeddings } from "../services/rag/embeddingService";

async function reprocessAllRagDocuments() {
  const uri = process.env.MONGO_URI?.trim();
  if (!uri) {
    throw new Error("MONGO_URI is not configured in environment.");
  }

  await mongoose.connect(uri);
  console.log("Connected to MongoDB for RAG document reprocessing.");

  try {
    const docs = await RagDocument.find().sort({ createdAt: 1 });
    console.log(`Found ${docs.length} RAG document(s) to reprocess.`);

    for (const doc of docs) {
      const oldChunkCount = await RagChunk.countDocuments({ documentId: doc._id });
      const fileExists = doc.filePath && fs.existsSync(doc.filePath);

      if (fileExists) {
        const updated = await processRagDocument(doc, {
          requestedLanguage:
            doc.languageSource === "manual" ? (doc.language as RagLanguage) : "auto",
          requestedCategory: doc.categorySource === "manual" ? doc.category : "auto",
        });

        const newChunks = await RagChunk.find({ documentId: doc._id })
          .select("chunkIndex sectionTitle topic category tokenEstimate charCount content")
          .sort({ chunkIndex: 1 })
          .lean();

        console.log(
          `\n[Reprocessed from file] ${updated.title} (${updated._id}) | status=${updated.status} | chunks: ${oldChunkCount} -> ${newChunks.length}`,
        );
        for (const ch of newChunks) {
          console.log(
            `  - Chunk #${ch.chunkIndex}: section="${ch.sectionTitle}" | topic=${ch.topic} | category=${ch.category} | ~${ch.tokenEstimate} tok (${ch.charCount} chars)\n    ${ch.content}`,
          );
        }
      } else {
        // Fallback when stored file is missing on disk: reconstruct text from existing chunks
        const existingChunks = await RagChunk.find({ documentId: doc._id })
          .sort({ chunkIndex: 1 })
          .lean();
        const combinedText = existingChunks.map((c) => c.content).join("\n\n").trim();
        if (!combinedText) {
          console.warn(
            `Skipping ${doc.title} (${doc._id}): neither file (${doc.filePath}) nor existing chunk text exists.`,
          );
          continue;
        }

        const chunks = createSemanticChunks(combinedText, {
          defaultCategory: doc.category,
        });
        const embedResult = await generateEmbeddings(
          chunks.map((c) =>
            c.sectionTitle &&
            !c.content.toLowerCase().startsWith(c.sectionTitle.toLowerCase())
              ? `${c.sectionTitle}: ${c.content}`
              : c.content,
          ),
          "document",
        );

        await RagChunk.deleteMany({ documentId: doc._id });
        await RagChunk.insertMany(
          chunks.map((chunk, idx) => ({
            documentId: doc._id,
            documentTitle: doc.title,
            content: chunk.content,
            normalizedContent: chunk.normalizedContent,
            language: doc.language,
            category:
              chunk.category !== "general_support" ? chunk.category : doc.category,
            sectionTitle: chunk.sectionTitle,
            topic: chunk.topic,
            approved: doc.approved,
            active: doc.active,
            chunkIndex: chunk.chunkIndex,
            charCount: chunk.charCount,
            tokenEstimate: chunk.tokenEstimate,
            embedding: embedResult.embeddings[idx],
            embeddingModel: embedResult.model,
            embeddingDimensions: embedResult.dimensions,
            metadata: {
              fileType: doc.fileType,
              originalFileName: doc.originalFileName,
              uploadedByAdminId: doc.uploadedByAdminId,
              documentCategory: doc.category,
              sectionTitle: chunk.sectionTitle,
              topic: chunk.topic,
              concepts: extractSemanticConcepts(chunk.content).conceptIds,
            },
          })),
        );

        doc.chunkCount = chunks.length;
        doc.embeddingModel = embedResult.model;
        doc.lastProcessedAt = new Date();
        await doc.save();

        console.log(
          `\n[Reprocessed from stored text] ${doc.title} (${doc._id}) | chunks: ${oldChunkCount} -> ${chunks.length}`,
        );
      }
    }
  } finally {
    await mongoose.disconnect();
  }
}

reprocessAllRagDocuments()
  .then(() => {
    console.log("\nRAG document reprocessing finished.");
    process.exit(0);
  })
  .catch((err) => {
    console.error("RAG document reprocessing failed:", err);
    process.exit(1);
  });
