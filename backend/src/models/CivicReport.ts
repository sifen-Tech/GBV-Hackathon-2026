import mongoose, { Document, Schema } from "mongoose";
import {
  CIVIC_REPORT_CATEGORIES,
  CIVIC_REPORT_STATUSES,
  CivicReportCategory,
  CivicReportStatus,
} from "../modules/civic/constants";

export interface ICivicEvidence {
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  sha256: string;
}

export interface ICivicReport extends Document {
  refCode: string;
  recoveryCodeHash?: string;
  category: CivicReportCategory;
  description: string;
  originalLanguage: string;
  incidentDate: Date;
  region: string;
  anonymous: boolean;
  reporterId?: string;
  assignedTo?: string;
  status: CivicReportStatus;
  reviewerNote?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  evidence?: ICivicEvidence;
  createdAt: Date;
  updatedAt: Date;
}

const civicReportSchema = new Schema<ICivicReport>(
  {
    refCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    recoveryCodeHash: {
      type: String,
      trim: true,
    },
    category: {
      type: String,
      enum: CIVIC_REPORT_CATEGORIES,
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    originalLanguage: {
      type: String,
      enum: ["en", "am", "om", "ti", "auto"],
      default: "auto",
    },
    incidentDate: {
      type: Date,
      required: true,
    },
    region: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    anonymous: {
      type: Boolean,
      default: true,
    },
    reporterId: {
      type: String,
      trim: true,
      default: undefined,
    },
    assignedTo: {
      type: String,
      trim: true,
    },
    status: {
      type: String,
      enum: CIVIC_REPORT_STATUSES,
      default: "received",
      index: true,
    },
    reviewerNote: {
      type: String,
      trim: true,
      maxlength: 1000,
    },
    reviewedBy: {
      type: String,
      trim: true,
    },
    reviewedAt: {
      type: Date,
    },
    evidence: {
      filename: { type: String, trim: true },
      originalName: { type: String, trim: true },
      mimeType: { type: String, trim: true },
      size: { type: Number },
      sha256: { type: String, trim: true },
    },
  },
  { timestamps: true },
);

export const CivicReport = mongoose.model<ICivicReport>(
  "CivicReport",
  civicReportSchema,
);
