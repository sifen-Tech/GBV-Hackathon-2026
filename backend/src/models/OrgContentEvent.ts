import mongoose, { Document, Schema } from "mongoose";

export type OrgContentEventType =
  | "awareness_view"
  | "training_view"
  | "training_complete";

/**
 * Stores ONLY coarse non-identifying engagement events for batch aggregation.
 * Never stores safelink_id, account_id, session_id, IP address, or precise timestamps.
 */
export interface IOrgContentEvent extends Document {
  org_id: string;
  event_type: OrgContentEventType;
  content_id: string;
  topic: string;
  coarse_period: string;
}

const orgContentEventSchema = new Schema<IOrgContentEvent>(
  {
    org_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    event_type: {
      type: String,
      enum: ["awareness_view", "training_view", "training_complete"],
      required: true,
      index: true,
    },
    content_id: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    coarse_period: {
      type: String,
      required: true,
      index: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  },
);

orgContentEventSchema.index({ org_id: 1, coarse_period: 1, event_type: 1 });

export const OrgContentEvent = mongoose.model<IOrgContentEvent>(
  "OrgContentEvent",
  orgContentEventSchema,
  "org_content_events",
);
