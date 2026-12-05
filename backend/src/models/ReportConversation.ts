import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";

export type ReportMessageKind =
  | "message"
  | "clarification_request"
  | "guidance"
  | "next_action";

export interface IReportMessage {
  message_id: string;
  sender: "user" | "reviewer";
  type: "text" | "audio";
  message_kind: ReportMessageKind;
  text: string;
  audio?: {
    storage_key: string;
    duration_ms: number;
    mime_type: string;
    size_bytes: number;
  } | null;
  timestamp: Date;
  deleted: boolean;
  deleted_at?: Date | null;
  seen_at?: Date | null;
  reply_to?: string | null;
}

export interface IReportConversation extends Document {
  report_id: string;
  reference_number: string;
  safelink_id: string;
  assigned_reviewer_id: string | null;
  messages: IReportMessage[];
  created_at: Date;
  updated_at: Date;
}

const AudioSchema = new Schema(
  {
    storage_key: { type: String, required: true },
    duration_ms: { type: Number, required: true, min: 1, max: 120000 },
    mime_type: { type: String, required: true },
    size_bytes: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const stripPrivateAudioFields = (_doc: unknown, ret: Record<string, any>) => {
  if (ret.audio && typeof ret.audio === "object") {
    const { storage_key: _omitted, ...safeAudio } = ret.audio;
    ret.audio = ret.deleted ? undefined : safeAudio;
  }
  return ret;
};

const ReportMessageSchema = new Schema<IReportMessage>(
  {
    message_id: {
      type: String,
      default: () => randomUUID(),
    },
    sender: {
      type: String,
      enum: ["user", "reviewer"],
      required: true,
    },
    type: {
      type: String,
      enum: ["text", "audio"],
      default: "text",
    },
    message_kind: {
      type: String,
      enum: ["message", "clarification_request", "guidance", "next_action"],
      default: "message",
    },
    text: {
      type: String,
      trim: true,
      default: "",
      maxlength: 5000,
    },
    audio: {
      type: AudioSchema,
      default: undefined,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    deleted: {
      type: Boolean,
      default: false,
    },
    deleted_at: {
      type: Date,
      default: null,
    },
    seen_at: {
      type: Date,
      default: null,
    },
    reply_to: {
      type: String,
      default: null,
    },
  },
  {
    _id: false,
    toJSON: { transform: stripPrivateAudioFields },
    toObject: { transform: stripPrivateAudioFields },
  },
);

const reportConversationSchema = new Schema<IReportConversation>(
  {
    report_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    reference_number: {
      type: String,
      required: true,
      index: true,
    },
    safelink_id: {
      type: String,
      required: true,
      index: true,
    },
    assigned_reviewer_id: {
      type: String,
      default: null,
      index: true,
    },
    messages: {
      type: [ReportMessageSchema],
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

export const ReportConversation =
  mongoose.models.ReportConversation ||
  mongoose.model<IReportConversation>(
    "ReportConversation",
    reportConversationSchema,
    "report_conversations",
  );
