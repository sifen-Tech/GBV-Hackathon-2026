import { Schema, model, Document } from "mongoose";

export type Language = "am" | "om" | "ti" | "en";
export type SurvivorAccountType = "anonymous" | "confidential";

export interface IOrgMembership {
  org_ref_enc: string;
  access_epoch: number;
  period_start: Date;
  period_end: Date;
  joined_coarse: string;
}

export interface ISession extends Document {
  safelink_id: string;
  password_hash: string | null;
  account_type?: SurvivorAccountType;
  recovery_code_hash?: string | null;
  org_membership?: IOrgMembership | null;
  token_version: number;
  failed_login_attempts: number;
  lockout_until?: Date | null;
  failed_recovery_attempts: number;
  recovery_lockout_until?: Date | null;
  language: Language;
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

    org_membership: {
      type: {
        org_ref_enc: { type: String, required: true },
        access_epoch: { type: Number, required: true, default: 1 },
        period_start: { type: Date, required: true },
        period_end: { type: Date, required: true },
        joined_coarse: { type: String, required: true },
      },
      default: null,
      _id: false,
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
