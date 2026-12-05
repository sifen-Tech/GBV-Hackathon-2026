import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";
import {
  ReportAttachmentSchema,
  type IReportAttachment,
  type IReportScreeningRecord,
  type ReporterRole,
} from "./Report";

export interface IDraftChatMessage {
  message_id: string;
  sender: "user";
  type: "text" | "audio";
  text: string;
  audio?: {
    storage_key: string;
    duration_ms: number;
    mime_type: string;
    size_bytes: number;
  };
  timestamp: Date;
}

export interface IReportDraft extends Document {
  draft_id: string;
  safelink_id: string;
  method: "chat" | "letter";
  reporter_role: ReporterRole;
  reporter_role_other?: string;
  screening?: IReportScreeningRecord | null;
  letter_title: string;
  letter_body: string;
  chat_messages: IDraftChatMessage[];
  attachments: IReportAttachment[];
  created_at: Date;
  updated_at: Date;
}

const DraftAudioSchema = new Schema(
  {
    storage_key: { type: String, required: true },
    duration_ms: { type: Number, required: true, min: 1, max: 120000 },
    mime_type: { type: String, required: true },
    size_bytes: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const DraftChatMessageSchema = new Schema<IDraftChatMessage>(
  {
    message_id: { type: String, default: () => randomUUID() },
    sender: { type: String, enum: ["user"], default: "user" },
    type: { type: String, enum: ["text", "audio"], default: "text" },
    text: { type: String, default: "", trim: true, maxlength: 4000 },
    audio: { type: DraftAudioSchema, default: undefined },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const DraftScreeningSchema = new Schema(
  {
    answers: {
      q1_category: { type: String, required: true },
      q2_unwanted_or_harmful: { type: String, required: true },
      q3_force_or_power_abuse: { type: String, required: true },
      q4_gender_connected: { type: String, required: true },
      q5_safety_dignity_impact: { type: String, required: true },
      q6_brief_description: { type: String, default: "", maxlength: 2000 },
    },
    outcome: { type: String, enum: ["potential_gbv", "unclear"], required: true },
    evaluated_at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const reportDraftSchema = new Schema<IReportDraft>(
  {
    draft_id: {
      type: String,
      required: true,
      unique: true,
      default: () => randomUUID(),
    },
    safelink_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    method: {
      type: String,
      enum: ["chat", "letter"],
      required: true,
    },
    reporter_role: {
      type: String,
      enum: ["survivor", "witness", "on_behalf", "other"],
      default: "survivor",
    },
    reporter_role_other: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },
    screening: {
      type: DraftScreeningSchema,
      default: null,
    },
    letter_title: {
      type: String,
      default: "",
      trim: true,
      maxlength: 200,
    },
    letter_body: {
      type: String,
      default: "",
      trim: true,
      maxlength: 15000,
    },
    chat_messages: {
      type: [DraftChatMessageSchema],
      default: [],
    },
    attachments: {
      type: [ReportAttachmentSchema],
      default: [],
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

reportDraftSchema.index({ safelink_id: 1, method: 1 }, { unique: true });

export const ReportDraft =
  mongoose.models.ReportDraft ||
  mongoose.model<IReportDraft>("ReportDraft", reportDraftSchema, "report_drafts");
