import { Schema, model, Document } from "mongoose";

export type Language = "am" | "om" | "ti" | "en";
export type SurvivorAccountType = "anonymous" | "confidential";

export interface ISession extends Document {
  safelink_id: string;
  password_hash: string | null;
  account_type?: SurvivorAccountType;
  recovery_code_hash?: string | null;
  token_version: number;
  failed_login_attempts: number;
  lockout_until?: Date | null;
  failed_recovery_attempts: number;
  recovery_lockout_until?: Date | null;
  language: Language;
  notifications_muted?: boolean;
  revoked_at: Date | null;
  expires_at: Date;
  consent_accepted_at: Date | null;
  created_at: Date;
}

const getDefaultSessionTtlMs = (): number => {
  const hours = Number(process.env.SESSION_TTL_HOURS || 168);
  return (Number.isFinite(hours) && hours > 0 ? hours : 168) * 60 * 60 * 1000;
};

const sessionSchema = new Schema<ISession>(
  {
    safelink_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },

    password_hash: {
      type: String,
      default: null,
    },

    account_type: {
      type: String,
      enum: ["anonymous", "confidential"],
      default: undefined,
    },

    recovery_code_hash: {
      type: String,
      default: null,
    },

    token_version: {
      type: Number,
      default: 0,
    },

    failed_login_attempts: {
      type: Number,
      default: 0,
    },

    lockout_until: {
      type: Date,
      default: null,
    },

    failed_recovery_attempts: {
      type: Number,
      default: 0,
    },

    recovery_lockout_until: {
      type: Date,
      default: null,
    },

    language: {
      type: String,
      enum: ["am", "om", "ti", "en"],
      required: true,
      default: "en",
    },

    notifications_muted: {
      type: Boolean,
      default: false,
    },

    revoked_at: {
      type: Date,
      default: null,
    },

    expires_at: {
      type: Date,
      default: () => new Date(Date.now() + getDefaultSessionTtlMs()),
      index: true,
    },

    consent_accepted_at: {
      type: Date,
      default: null,
    },

    created_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  },
);

export const Session = model<ISession>("Session", sessionSchema);
