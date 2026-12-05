import mongoose, { Document, Schema } from "mongoose";

export type RagLanguage = "en" | "am" | "om" | "ti";
export type RagFileType = "pdf" | "docx" | "txt";
export type RagCategory =
  | "legal"
  | "psychological"
  | "medical"
  | "safety"
  | "general_support";
export type RagDocumentStatus = "processing" | "ready" | "failed";

export interface IRagDocument extends Document {
  title: string;
  description: string;
  originalFileName: string;
  fileType: RagFileType;
  mimeType: string;
  fileSizeBytes: number;
  filePath: string;
  language: RagLanguage;
  detectedLanguage: RagLanguage;
  languageSource: "manual" | "auto";
  category: RagCategory;
  detectedCategory: RagCategory;
  categorySource: "manual" | "auto";
  status: RagDocumentStatus;
  errorMessage?: string | null;
  approved: boolean;
  active: boolean;
  chunkCount: number;
  extractedCharCount: number;
  embeddingModel: string;
  uploadedByAdminId: string;
  uploadedByAdminName: string;
  uploadedByAdminEmail: string;
  lastProcessedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ragDocumentSchema = new Schema<IRagDocument>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2000,
    },
    originalFileName: {
      type: String,
      required: true,
      trim: true,
    },
    fileType: {
      type: String,
      enum: ["pdf", "docx", "txt"],
      required: true,
    },
    mimeType: {
      type: String,
      default: "application/octet-stream",
    },
    fileSizeBytes: {
      type: Number,
      default: 0,
    },
    filePath: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      enum: ["en", "am", "om", "ti"],
      required: true,
      index: true,
    },
    detectedLanguage: {
      type: String,
      enum: ["en", "am", "om", "ti"],
      required: true,
    },
    languageSource: {
      type: String,
      enum: ["manual", "auto"],
      default: "manual",
    },
    category: {
      type: String,
      enum: ["legal", "psychological", "medical", "safety", "general_support"],
      required: true,
      index: true,
    },
    detectedCategory: {
      type: String,
      enum: ["legal", "psychological", "medical", "safety", "general_support"],
      required: true,
    },
    categorySource: {
      type: String,
      enum: ["manual", "auto"],
      default: "manual",
    },
    status: {
      type: String,
      enum: ["processing", "ready", "failed"],
      default: "processing",
      index: true,
    },
    errorMessage: {
      type: String,
      default: null,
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
    chunkCount: {
      type: Number,
      default: 0,
    },
    extractedCharCount: {
      type: Number,
      default: 0,
    },
    embeddingModel: {
      type: String,
      default: "",
    },
    uploadedByAdminId: {
      type: String,
      required: true,
      index: true,
    },
    uploadedByAdminName: {
      type: String,
      default: "Administrator",
    },
    uploadedByAdminEmail: {
      type: String,
      default: "",
    },
    lastProcessedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

ragDocumentSchema.index({ approved: 1, active: 1, status: 1 });

export default mongoose.models.RagDocument ||
  mongoose.model<IRagDocument>("RagDocument", ragDocumentSchema, "rag_documents");
