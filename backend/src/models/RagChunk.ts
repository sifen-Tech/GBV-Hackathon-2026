import mongoose, { Document, Schema, Types } from "mongoose";
import type { RagCategory, RagLanguage } from "./RagDocument";

export interface IRagChunk extends Document {
  documentId: Types.ObjectId;
  documentTitle: string;
  content: string;
  normalizedContent: string;
  language: RagLanguage;
  category: RagCategory;
  sectionTitle: string;
  topic: string;
  approved: boolean;
  active: boolean;
  chunkIndex: number;
  charCount: number;
  tokenEstimate: number;
  embedding: number[];
  embeddingModel: string;
  embeddingDimensions: number;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const ragChunkSchema = new Schema<IRagChunk>(
  {
    documentId: {
      type: Schema.Types.ObjectId,
      ref: "RagDocument",
      required: true,
      index: true,
    },
    documentTitle: {
      type: String,
      required: true,
      trim: true,
    },
    content: {
      type: String,
      required: true,
    },
    normalizedContent: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      enum: ["en", "am", "om", "ti"],
      required: true,
      index: true,
    },
    category: {
      type: String,
      enum: ["legal", "psychological", "medical", "safety", "general_support"],
      required: true,
      index: true,
    },
    sectionTitle: {
      type: String,
      trim: true,
      default: "",
    },
    topic: {
      type: String,
      trim: true,
      default: "general_support",
      index: true,
    },
    approved: {
      type: Boolean,
      default: true,
      index: true,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
    },
    charCount: {
      type: Number,
      default: 0,
    },
    tokenEstimate: {
      type: Number,
      default: 0,
    },
    embedding: {
      type: [Number],
      required: true,
    },
    embeddingModel: {
      type: String,
      required: true,
    },
    embeddingDimensions: {
      type: Number,
      required: true,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  },
);

ragChunkSchema.index({ approved: 1, active: 1, category: 1, language: 1 });
ragChunkSchema.index({ documentId: 1, chunkIndex: 1 });

export default mongoose.models.RagChunk ||
  mongoose.model<IRagChunk>("RagChunk", ragChunkSchema, "rag_chunks");
