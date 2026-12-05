import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";
import type { AdvisorType } from "./Conversation";

export interface ISharedInformationLog extends Document {
  share_id: string;
  shared_by_user_id: string;
  recipient_conversation_id: string;
  recipient_advisor_id: string;
  recipient_advisor_type: AdvisorType;
  source_advisor_types: AdvisorType[];
  selected_information_ids: string[];
  shared_content: string;
  user_consent: boolean;
  encryption_version: string;
  shared_at: Date;
}

const sharedInformationLogSchema = new Schema<ISharedInformationLog>(
  {
    share_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => `SH-${randomUUID()}`,
      trim: true,
    },
    shared_by_user_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    recipient_conversation_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    recipient_advisor_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    recipient_advisor_type: {
      type: String,
      enum: ["medical", "legal", "psychological"],
      required: true,
    },
    source_advisor_types: {
      type: [String],
      enum: ["medical", "legal", "psychological"],
      default: [],
    },
    selected_information_ids: {
      type: [String],
      required: true,
      default: [],
    },
    shared_content: {
      type: String,
      required: true,
      maxlength: 32000,
    },
    user_consent: {
      type: Boolean,
      required: true,
    },
    encryption_version: {
      type: String,
      default: "v1",
    },
    shared_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    collection: "shared_information_logs",
  },
);

sharedInformationLogSchema.index({ shared_by_user_id: 1, shared_at: -1 });

export const SharedInformationLog =
  mongoose.models.SharedInformationLog ||
  mongoose.model<ISharedInformationLog>(
    "SharedInformationLog",
    sharedInformationLogSchema,
  );
