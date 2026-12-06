import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";
import type { AdvisorType } from "./Advisor";
import type { RagCategory, RagLanguage } from "./RagDocument";

export interface IRagCitation {
  documentId: string;
  title: string;
  sectionTitle?: string;
  pageNumber?: number | null;
  category: RagCategory;
  language: RagLanguage;
  chunkIndex: number;
  score: number;
  excerpt: string;
}

export interface IRagRecommendation {
  advisor_type: AdvisorType;
  confidence: number;
  reason: string;
  matched_needs: string[];
}

export interface IRagMessage {
  message_id: string;
  sender: "user" | "assistant";
  input_mode: "text" | "voice";
  text: string;
  original_transcript?: string | null;
  detected_language?: RagLanguage | null;
  response_language?: RagLanguage | null;
  citations: IRagCitation[];
  recommendations: IRagRecommendation[];
  needs_clarification: boolean;
  immediate_danger: boolean;
  insufficient_documentation: boolean;
  timestamp: Date;
}

export interface IRagHandoffRecord {
  conversation_id: string;
  advisor_type: AdvisorType;
  consent_given: boolean;
  consent_scope: "none" | "summary" | "selected_messages";
  shared_summary: string;
  consented_at: Date;
}

export interface IRagConversation extends Document {
  rag_conversation_id: string;
  session_id: string;
  preferred_language: RagLanguage;
  auto_detect_language: boolean;
  encryption_version?: string;
  messages: IRagMessage[];
  handoffs: IRagHandoffRecord[];
  deleted_for_user: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ragCitationSchema = new Schema<IRagCitation>(
  {
    documentId: { type: String, required: true },
    title: { type: String, required: true },
    sectionTitle: { type: String, trim: true, default: "" },
    pageNumber: { type: Number, default: null },
    category: {
      type: String,
      enum: ["legal", "psychological", "medical", "safety", "general_support"],
      required: true,
    },
    language: {
      type: String,
      enum: ["en", "am", "om", "ti"],
      required: true,
    },
    chunkIndex: { type: Number, required: true },
    score: { type: Number, required: true },
    excerpt: { type: String, required: true },
  },
  { _id: false },
);

const ragRecommendationSchema = new Schema<IRagRecommendation>(
  {
    advisor_type: {
      type: String,
      enum: ["legal", "psychological", "medical"],
      required: true,
    },
    confidence: { type: Number, required: true },
    reason: { type: String, required: true },
    matched_needs: { type: [String], default: [] },
  },
  { _id: false },
);

const ragMessageSchema = new Schema<IRagMessage>(
  {
    message_id: {
      type: String,
      default: () => randomUUID(),
    },
    sender: {
      type: String,
      enum: ["user", "assistant"],
      required: true,
    },
    input_mode: {
      type: String,
      enum: ["text", "voice"],
      default: "text",
    },
    text: {
      type: String,
      required: true,
      trim: true,
    },
    original_transcript: {
      type: String,
      default: null,
    },
    detected_language: {
      type: String,
      enum: ["en", "am", "om", "ti", null],
      default: null,
    },
    response_language: {
      type: String,
      enum: ["en", "am", "om", "ti", null],
      default: null,
    },
    citations: {
      type: [ragCitationSchema],
      default: [],
    },
    recommendations: {
      type: [ragRecommendationSchema],
      default: [],
    },
    needs_clarification: {
      type: Boolean,
      default: false,
    },
    immediate_danger: {
      type: Boolean,
      default: false,
    },
    insufficient_documentation: {
      type: Boolean,
      default: false,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const ragHandoffSchema = new Schema<IRagHandoffRecord>(
  {
    conversation_id: { type: String, required: true },
    advisor_type: {
      type: String,
      enum: ["legal", "psychological", "medical"],
      required: true,
    },
    consent_given: { type: Boolean, required: true },
    consent_scope: {
      type: String,
      enum: ["none", "summary", "selected_messages"],
      default: "none",
    },
    shared_summary: { type: String, default: "" },
    consented_at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const ragConversationSchema = new Schema<IRagConversation>(
  {
    rag_conversation_id: {
      type: String,
      required: true,
      unique: true,
      default: () => `RAG-${randomUUID()}`,
    },
    session_id: {
      type: String,
      required: true,
      index: true,
    },
    preferred_language: {
      type: String,
      enum: ["en", "am", "om", "ti"],
      default: "en",
    },
    auto_detect_language: {
      type: Boolean,
      default: true,
    },
    encryption_version: {
      type: String,
      default: "v1",
    },
    messages: {
      type: [ragMessageSchema],
      default: [],
    },
    handoffs: {
      type: [ragHandoffSchema],
      default: [],
    },
    deleted_for_user: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

ragConversationSchema.index({ session_id: 1, deleted_for_user: 1, updatedAt: -1 });

export default mongoose.models.RagConversation ||
  mongoose.model<IRagConversation>(
    "RagConversation",
    ragConversationSchema,
    "rag_conversations",
  );
