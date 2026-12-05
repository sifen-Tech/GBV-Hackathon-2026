import mongoose, { Document, Schema } from "mongoose";

export type EmergencyRequestStatus =
  | "pending"
  | "acknowledged"
  | "dispatched"
  | "resolved";

export interface IEmergencyAssistanceRequest extends Document {
  request_id: string;
  contact_id: string;
  sector_name: string;
  sector_key: string;
  message: string;
  location_text?: string;
  preferred_safe_contact?: string;
  safelink_id?: string | null;
  account_type?: "anonymous" | "confidential" | null;
  status: EmergencyRequestStatus;
  admin_notes?: string;
  handled_by_admin_id?: string | null;
  handled_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

const emergencyAssistanceRequestSchema = new Schema<IEmergencyAssistanceRequest>(
  {
    request_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    contact_id: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    sector_name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    sector_key: {
      type: String,
      default: "general",
      trim: true,
      maxlength: 60,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    location_text: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    preferred_safe_contact: {
      type: String,
      default: "",
      trim: true,
      maxlength: 180,
    },
    safelink_id: {
      type: String,
      default: null,
      index: true,
    },
    account_type: {
      type: String,
      enum: ["anonymous", "confidential"],
      default: null,
    },
    status: {
      type: String,
      enum: ["pending", "acknowledged", "dispatched", "resolved"],
      default: "pending",
      index: true,
    },
    admin_notes: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    handled_by_admin_id: {
      type: String,
      default: null,
    },
    handled_at: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export const EmergencyAssistanceRequest =
  mongoose.models.EmergencyAssistanceRequest ||
  mongoose.model<IEmergencyAssistanceRequest>(
    "EmergencyAssistanceRequest",
    emergencyAssistanceRequestSchema,
    "emergency_assistance_requests",
  );
