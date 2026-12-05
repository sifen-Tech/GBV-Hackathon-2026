import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";

export type ReportAuditAction =
  | "report_submitted"
  | "report_claimed"
  | "status_changed"
  | "reviewer_message_sent"
  | "user_reply_sent"
  | "information_requested"
  | "action_recorded"
  | "evidence_opened"
  | "referral_made";

export interface IReportAuditLog extends Document {
  audit_id: string;
  report_id: string;
  reference_number: string;
  actor_id: string;
  actor_role: "survivor" | "reviewer" | "system";
  action: ReportAuditAction;
  metadata?: {
    from_status?: string;
    to_status?: string;
    report_type?: string;
    method?: string;
    message_kind?: string;
    attachment_category?: string;
  };
  created_at: Date;
}

const reportAuditLogSchema = new Schema<IReportAuditLog>(
  {
    audit_id: {
      type: String,
      required: true,
      unique: true,
      default: () => randomUUID(),
    },
    report_id: {
      type: String,
      required: true,
      index: true,
    },
    reference_number: {
      type: String,
      required: true,
      index: true,
    },
    actor_id: {
      type: String,
      required: true,
    },
    actor_role: {
      type: String,
      enum: ["survivor", "reviewer", "system"],
      required: true,
    },
    action: {
      type: String,
      enum: [
        "report_submitted",
        "report_claimed",
        "status_changed",
        "reviewer_message_sent",
        "user_reply_sent",
        "information_requested",
        "action_recorded",
        "evidence_opened",
        "referral_made",
      ],
      required: true,
    },
    metadata: {
      from_status: { type: String },
      to_status: { type: String },
      report_type: { type: String },
      method: { type: String },
      message_kind: { type: String },
      attachment_category: { type: String },
    },
    created_at: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { versionKey: false },
);

reportAuditLogSchema.index({ report_id: 1, created_at: -1 });

export const ReportAuditLog =
  mongoose.models.ReportAuditLog ||
  mongoose.model<IReportAuditLog>(
    "ReportAuditLog",
    reportAuditLogSchema,
    "report_audit_logs",
  );
