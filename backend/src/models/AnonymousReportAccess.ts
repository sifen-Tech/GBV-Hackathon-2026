import mongoose, { Document, Schema } from "mongoose";

export interface IAnonymousReportAccess extends Document {
  report_id: string;
  reference_number: string;
  recovery_code_hash: string;
  failed_attempts: number;
  lockout_until: Date | null;
  last_accessed_at: Date | null;
  created_at: Date;
}

const anonymousReportAccessSchema = new Schema<IAnonymousReportAccess>(
  {
    report_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    reference_number: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      uppercase: true,
    },
    recovery_code_hash: {
      type: String,
      required: true,
    },
    failed_attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockout_until: {
      type: Date,
      default: null,
    },
    last_accessed_at: {
      type: Date,
      default: null,
    },
    created_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  },
);

export const AnonymousReportAccess =
  mongoose.models.AnonymousReportAccess ||
  mongoose.model<IAnonymousReportAccess>(
    "AnonymousReportAccess",
    anonymousReportAccessSchema,
    "anonymous_report_access",
  );
