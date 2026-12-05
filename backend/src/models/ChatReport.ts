import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";

export const CHAT_REPORT_CATEGORIES = [
  "Harassment",
  "Threats or intimidation",
  "Inappropriate messages",
  "Abusive language",
  "Discrimination",
  "Sexual harassment",
  "Sharing inappropriate content",
  "Misconduct",
  "Other",
] as const;

export type ChatReportCategory = (typeof CHAT_REPORT_CATEGORIES)[number];

export const CHAT_REPORT_STATUSES = [
  "pending",
  "under_review",
  "resolved",
  "dismissed",
] as const;

export type ChatReportStatus = (typeof CHAT_REPORT_STATUSES)[number];

export const CHAT_REPORT_ADMIN_ACTIONS = [
  "none",
  "warning_issued",
  "conversation_flagged",
  "user_blocked",
  "user_unblocked",
  "advisor_deactivated",
  "advisor_reactivated",
  "no_violation",
  "other",
] as const;

export type ChatReportAdminAction = (typeof CHAT_REPORT_ADMIN_ACTIONS)[number];

export type ChatReportParticipantRole = "user" | "advisor";

export interface IChatReportMessageSnapshot {
  message_id: string;
  sender: "user" | "advisor";
  type: "text" | "audio";
  text: string;
  timestamp: Date;
}

export interface IChatReportEvidence {
  note: string;
  message_snapshots: IChatReportMessageSnapshot[];
}

export interface IChatReportActionEntry {
  action_id: string;
  admin_id: string;
  action_type: "submitted" | "status_updated" | "note_added" | "admin_action";
  from_status: ChatReportStatus | null;
  to_status: ChatReportStatus;
  administrative_action: ChatReportAdminAction;
  note: string;
  created_at: Date;
}

export interface IChatReport extends Document {
  report_id: string;
  reporter_id: string;
  reporter_role: ChatReportParticipantRole;
  reported_user_id: string;
  reported_user_role: ChatReportParticipantRole;
  conversation_id: string;
  message_id: string | null;
  report_category: ChatReportCategory;
  report_description: string;
  evidence: IChatReportEvidence;
  status: ChatReportStatus;
  admin_notes: string;
  assigned_admin_id: string | null;
  blocked_by_advisor: boolean;
  administrative_action: ChatReportAdminAction;
  action_history: IChatReportActionEntry[];
  created_at: Date;
  updated_at: Date;
}

const MessageSnapshotSchema = new Schema<IChatReportMessageSnapshot>(
  {
    message_id: { type: String, required: true, trim: true },
    sender: { type: String, enum: ["user", "advisor"], required: true },
    type: { type: String, enum: ["text", "audio"], default: "text" },
    text: { type: String, default: "", maxlength: 4000 },
    timestamp: { type: Date, required: true },
  },
  { _id: false },
);

const EvidenceSchema = new Schema<IChatReportEvidence>(
  {
    note: { type: String, default: "", trim: true, maxlength: 1000 },
    message_snapshots: { type: [MessageSnapshotSchema], default: [] },
  },
  { _id: false },
);

const ActionHistorySchema = new Schema<IChatReportActionEntry>(
  {
    action_id: { type: String, default: () => randomUUID() },
    admin_id: { type: String, required: true, trim: true },
    action_type: {
      type: String,
      enum: ["submitted", "status_updated", "note_added", "admin_action"],
      required: true,
    },
    from_status: {
      type: String,
      enum: [...CHAT_REPORT_STATUSES, null],
      default: null,
    },
    to_status: {
      type: String,
      enum: CHAT_REPORT_STATUSES,
      required: true,
    },
    administrative_action: {
      type: String,
      enum: CHAT_REPORT_ADMIN_ACTIONS,
      default: "none",
    },
    note: { type: String, default: "", trim: true, maxlength: 2000 },
    created_at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const chatReportSchema = new Schema<IChatReport>(
  {
    report_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    reporter_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    reporter_role: {
      type: String,
      enum: ["user", "advisor"],
      required: true,
      index: true,
    },
    reported_user_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    reported_user_role: {
      type: String,
      enum: ["user", "advisor"],
      required: true,
      index: true,
    },
    conversation_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    message_id: {
      type: String,
      default: null,
      trim: true,
    },
    report_category: {
      type: String,
      enum: CHAT_REPORT_CATEGORIES,
      required: true,
    },
    report_description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    evidence: {
      type: EvidenceSchema,
      default: () => ({ note: "", message_snapshots: [] }),
    },
    status: {
      type: String,
      enum: CHAT_REPORT_STATUSES,
      default: "pending",
      index: true,
    },
    admin_notes: {
      type: String,
      default: "",
      trim: true,
      maxlength: 2000,
    },
    assigned_admin_id: {
      type: String,
      default: null,
      index: true,
      trim: true,
    },
    blocked_by_advisor: {
      type: Boolean,
      default: false,
      index: true,
    },
    administrative_action: {
      type: String,
      enum: CHAT_REPORT_ADMIN_ACTIONS,
      default: "none",
    },
    action_history: {
      type: [ActionHistorySchema],
      default: [],
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "chat_reports",
  },
);

chatReportSchema.index({ created_at: -1 });
chatReportSchema.index({
  reporter_id: 1,
  reporter_role: 1,
  conversation_id: 1,
  message_id: 1,
  status: 1,
});

export const ChatReport =
  mongoose.models.ChatReport ||
  mongoose.model<IChatReport>("ChatReport", chatReportSchema);
