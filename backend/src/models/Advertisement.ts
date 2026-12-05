import mongoose, { Document, Schema } from "mongoose";

export const AD_PLACEMENTS = [
  "public_video_feed",
  "awareness_section",
  "public_landing",
  "justice_portal",
] as const;

export type AdPlacement = (typeof AD_PLACEMENTS)[number];

export const AD_STATUSES = [
  "pending_approval",
  "approved",
  "active",
  "paused",
  "rejected",
  "expired",
] as const;

export type AdStatus = (typeof AD_STATUSES)[number];

export type AdMediaType = "image" | "video";
export type AdPaymentStatus = "pending" | "confirmed" | "demo_confirmed";

export interface IAdvertisement extends Document {
  ad_id: string;
  title: string;
  description: string;
  advertiser_name: string;
  advertiser_company: string;
  advertiser_email: string;
  advertiser_phone: string | null;
  campaign_name: string;
  media_type: AdMediaType;
  media_file_name: string | null;
  media_mime_type: string | null;
  media_url: string | null;
  destination_url: string;
  placement: AdPlacement;
  status: AdStatus;
  start_date: Date;
  end_date: Date;
  agreed_payment: number;
  currency: string;
  payment_status: AdPaymentStatus;
  is_demo_payment: boolean;
  impressions: number;
  clicks: number;
  reviewed_by_admin_id: string | null;
  reviewed_at: Date | null;
  rejection_reason: string | null;
  created_by_admin_id: string | null;
  created_at: Date;
  updated_at: Date;
}

const advertisementSchema = new Schema<IAdvertisement>(
  {
    ad_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    advertiser_name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    advertiser_company: {
      type: String,
      default: "",
      trim: true,
      maxlength: 160,
    },
    advertiser_email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 180,
    },
    advertiser_phone: {
      type: String,
      default: null,
      trim: true,
      maxlength: 50,
    },
    campaign_name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    media_type: {
      type: String,
      enum: ["image", "video"],
      required: true,
      default: "image",
    },
    media_file_name: {
      type: String,
      default: null,
    },
    media_mime_type: {
      type: String,
      default: null,
    },
    media_url: {
      type: String,
      default: null,
      trim: true,
      maxlength: 500,
    },
    destination_url: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    placement: {
      type: String,
      enum: AD_PLACEMENTS,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: AD_STATUSES,
      required: true,
      default: "pending_approval",
      index: true,
    },
    start_date: {
      type: Date,
      required: true,
    },
    end_date: {
      type: Date,
      required: true,
      index: true,
    },
    agreed_payment: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    currency: {
      type: String,
      required: true,
      default: "ETB",
      uppercase: true,
      trim: true,
    },
    payment_status: {
      type: String,
      enum: ["pending", "confirmed", "demo_confirmed"],
      default: "pending",
    },
    is_demo_payment: {
      type: Boolean,
      default: false,
    },
    impressions: {
      type: Number,
      default: 0,
      min: 0,
    },
    clicks: {
      type: Number,
      default: 0,
      min: 0,
    },
    reviewed_by_admin_id: {
      type: String,
      default: null,
    },
    reviewed_at: {
      type: Date,
      default: null,
    },
    rejection_reason: {
      type: String,
      default: null,
    },
    created_by_admin_id: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
    versionKey: false,
  },
);

advertisementSchema.index({ placement: 1, status: 1, start_date: 1, end_date: 1 });

export const Advertisement =
  mongoose.models.Advertisement ||
  mongoose.model<IAdvertisement>(
    "Advertisement",
    advertisementSchema,
    "advertisements",
  );
