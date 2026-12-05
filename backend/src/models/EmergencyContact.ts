import mongoose, { Document, Schema } from "mongoose";

export interface IEmergencyContact extends Document {
  contact_id: string;
  label_key: string;
  name: string;
  number: string;
  availability: string;
  notes: string;
  active: boolean;
  sort_order: number;
  updated_at: Date;
}

const emergencyContactSchema = new Schema<IEmergencyContact>(
  {
    contact_id: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    label_key: {
      type: String,
      default: "general",
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    number: {
      type: String,
      required: true,
      trim: true,
      maxlength: 60,
    },
    availability: {
      type: String,
      default: "24/7",
      trim: true,
      maxlength: 60,
    },
    notes: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },
    active: {
      type: Boolean,
      default: true,
    },
    sort_order: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: {
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  },
);

export const EmergencyContact =
  mongoose.models.EmergencyContact ||
  mongoose.model<IEmergencyContact>(
    "EmergencyContact",
    emergencyContactSchema,
    "emergency_contacts",
  );
