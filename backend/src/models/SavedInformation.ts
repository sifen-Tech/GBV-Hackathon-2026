import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";
import type { AdvisorType } from "./Conversation";

export interface ISavedInformation extends Document {
  saved_info_id: string;
  user_id: string;
  source_conversation_id: string;
  source_advisor_id: string;
  source_advisor_type: AdvisorType;
  original_message_id: string | null;
  saved_content: string;
  suggestion_tags: string[];
  encryption_version: string;
  created_at: Date;
  updated_at: Date;
}

const savedInformationSchema = new Schema<ISavedInformation>(
  {
    saved_info_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      default: () => `SI-${randomUUID()}`,
      trim: true,
    },
    user_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    source_conversation_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    source_advisor_id: {
      type: String,
      required: true,
      trim: true,
    },
    source_advisor_type: {
      type: String,
      enum: ["medical", "legal", "psychological"],
      required: true,
      index: true,
    },
    original_message_id: {
      type: String,
      default: null,
      trim: true,
    },
    saved_content: {
      type: String,
      required: true,
      maxlength: 16000,
    },
    suggestion_tags: {
      type: [String],
      default: [],
    },
    encryption_version: {
      type: String,
      default: "v1",
    },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    collection: "saved_information",
  },
);

savedInformationSchema.index({ user_id: 1, created_at: -1 });
savedInformationSchema.index({
  user_id: 1,
  source_conversation_id: 1,
  original_message_id: 1,
});

export const SavedInformation =
  mongoose.models.SavedInformation ||
  mongoose.model<ISavedInformation>("SavedInformation", savedInformationSchema);
