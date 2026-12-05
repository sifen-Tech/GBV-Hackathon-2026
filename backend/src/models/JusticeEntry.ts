import mongoose, { Document, Schema } from "mongoose";

export interface IJusticePhoto {
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
}

export interface IJusticeEntry extends Document {
  title: string;
  summary: string;
  decision: string;
  sanction: string;
  originalLanguage: string;
  category: string;
  decisionDate: Date;
  officialSourceUrl: string;
  photo?: IJusticePhoto;
  photoAlt?: string;
  photoPermissionConfirmed: boolean;
  verified: boolean;
  published: boolean;
  isDemo: boolean;
  verifiedBy?: string;
  verifiedAt?: Date;
  publishedBy?: string;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const justiceEntrySchema = new Schema<IJusticeEntry>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 220,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    decision: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1500,
    },
    sanction: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    originalLanguage: {
      type: String,
      enum: ["en", "am", "om", "ti", "auto"],
      default: "en",
    },
    category: {
      type: String,
      default: "procurement",
      trim: true,
      maxlength: 80,
      index: true,
    },
    decisionDate: {
      type: Date,
      required: true,
    },
    officialSourceUrl: {
      type: String,
      required: true,
      trim: true,
    },
    photo: {
      filename: { type: String, trim: true },
      originalName: { type: String, trim: true },
      mimeType: { type: String, trim: true },
      size: { type: Number },
    },
    photoAlt: {
      type: String,
      trim: true,
      maxlength: 250,
    },
    photoPermissionConfirmed: {
      type: Boolean,
      default: false,
    },
    verified: {
      type: Boolean,
      default: false,
      index: true,
    },
    published: {
      type: Boolean,
      default: false,
      index: true,
    },
    isDemo: {
      type: Boolean,
      default: true,
    },
    verifiedBy: {
      type: String,
      trim: true,
    },
    verifiedAt: {
      type: Date,
    },
    publishedBy: {
      type: String,
      trim: true,
    },
    publishedAt: {
      type: Date,
    },
  },
  { timestamps: true },
);

export const JusticeEntry = mongoose.model<IJusticeEntry>(
  "JusticeEntry",
  justiceEntrySchema,
);
