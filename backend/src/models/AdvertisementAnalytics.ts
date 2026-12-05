import mongoose, { Document, Schema } from "mongoose";
import type { AdPlacement } from "./Advertisement";

export interface IAdvertisementAnalytics extends Document {
  ad_id: string;
  placement: AdPlacement;
  date_bucket: string;
  impressions: number;
  clicks: number;
}

const advertisementAnalyticsSchema = new Schema<IAdvertisementAnalytics>(
  {
    ad_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    placement: {
      type: String,
      required: true,
      trim: true,
    },
    date_bucket: {
      type: String,
      required: true,
      trim: true,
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
  },
  {
    versionKey: false,
  },
);

advertisementAnalyticsSchema.index(
  { ad_id: 1, date_bucket: 1 },
  { unique: true },
);

export const AdvertisementAnalytics =
  mongoose.models.AdvertisementAnalytics ||
  mongoose.model<IAdvertisementAnalytics>(
    "AdvertisementAnalytics",
    advertisementAnalyticsSchema,
    "advertisement_analytics",
  );
