import mongoose, { Document, Schema } from "mongoose";
import type { Language } from "./Session";

export type ConfidentialGender =
  | "female"
  | "male"
  | "non_binary"
  | "other"
  | "prefer_not_to_say";

export type SafeContactMethod =
  | "none"
  | "in_app_only"
  | "email"
  | "phone"
  | "sms";

export interface ISafeContactPreferences {
  preferred_method: SafeContactMethod;
  safe_to_call: boolean;
  safe_to_leave_message: boolean;
  do_not_contact: boolean;
}

export interface IConfidentialProfile extends Document {
  safelink_id: string;
  name: string;
  age: number | null;
  gender: ConfidentialGender;
  phone: string | null;
  phone_hash?: string | null;
  phone_verified: boolean;
  email: string | null;
  email_hash?: string | null;
  email_verified: boolean;
  preferred_language: Language;
  safe_contact_preferences: ISafeContactPreferences;
  encrypted_details?: {
    v: string;
    iv: string;
    tag: string;
    ct: string;
  } | null;
  encryption_version?: string;

  verification_channel: "email" | "phone" | null;
  verification_code_hash: string | null;
  verification_code_expires: Date | null;
  verification_attempts: number;

  reset_channel: "email" | "phone" | null;
  reset_code_hash: string | null;
  reset_code_expires: Date | null;
  reset_attempts: number;
  reset_token_hash: string | null;
  reset_token_expires: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

const safeContactPreferencesSchema = new Schema<ISafeContactPreferences>(
  {
    preferred_method: {
      type: String,
      enum: ["none", "in_app_only", "email", "phone", "sms"],
      default: "in_app_only",
    },
    safe_to_call: {
      type: Boolean,
      default: false,
    },
    safe_to_leave_message: {
      type: Boolean,
      default: false,
    },
    do_not_contact: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false },
);

const confidentialProfileSchema = new Schema<IConfidentialProfile>(
  {
    safelink_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    name: {
      type: String,
      trim: true,
      default: "",
    },
    age: {
      type: Number,
      min: 1,
      max: 120,
      default: null,
    },
    gender: {
      type: String,
      enum: ["female", "male", "non_binary", "other", "prefer_not_to_say"],
      default: "prefer_not_to_say",
    },
    phone: {
      type: String,
      trim: true,
      default: null,
    },
    phone_hash: {
      type: String,
      default: null,
    },
    phone_verified: {
      type: Boolean,
      default: false,
    },
    email: {
      type: String,
      trim: true,
      default: null,
    },
    email_hash: {
      type: String,
      default: null,
    },
    email_verified: {
      type: Boolean,
      default: false,
    },
    encrypted_details: {
      type: Schema.Types.Mixed,
      default: null,
    },
    encryption_version: {
      type: String,
      default: "v1",
    },
    preferred_language: {
      type: String,
      enum: ["en", "am", "om", "ti"],
      default: "en",
    },
    safe_contact_preferences: {
      type: safeContactPreferencesSchema,
      default: () => ({
        preferred_method: "in_app_only",
        safe_to_call: false,
        safe_to_leave_message: false,
        do_not_contact: false,
      }),
    },

    verification_channel: {
      type: String,
      enum: ["email", "phone", null],
      default: null,
    },
    verification_code_hash: {
      type: String,
      default: null,
    },
    verification_code_expires: {
      type: Date,
      default: null,
    },
    verification_attempts: {
      type: Number,
      default: 0,
    },

    reset_channel: {
      type: String,
      enum: ["email", "phone", null],
      default: null,
    },
    reset_code_hash: {
      type: String,
      default: null,
    },
    reset_code_expires: {
      type: Date,
      default: null,
    },
    reset_attempts: {
      type: Number,
      default: 0,
    },
    reset_token_hash: {
      type: String,
      default: null,
    },
    reset_token_expires: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

confidentialProfileSchema.index(
  { email_hash: 1 },
  {
    unique: true,
    partialFilterExpression: { email_hash: { $type: "string" } },
  },
);

confidentialProfileSchema.index(
  { phone_hash: 1 },
  {
    unique: true,
    partialFilterExpression: { phone_hash: { $type: "string" } },
  },
);

export const ConfidentialProfile = mongoose.model<IConfidentialProfile>(
  "ConfidentialProfile",
  confidentialProfileSchema,
  "confidential_profiles",
);
