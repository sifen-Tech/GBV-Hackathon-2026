import mongoose, { Document, Schema } from "mongoose";

export interface IAdmin extends Document {
  admin_id: string;
  name?: string;
  email?: string | null;
  password_hash: string;
  mustChangePassword: boolean;
  token_version: number;
  failed_login_attempts: number;
  lockout_until?: Date | null;
  resetOtpHash?: string | null;
  resetOtpExpires?: Date | null;
  resetOtpAttempts: number;
  resetTokenHash?: string | null;
  resetTokenExpires?: Date | null;
  created_at: Date;
  updated_at: Date;
}

const adminSchema = new Schema<IAdmin>(
  {
    admin_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },

    name: {
      type: String,
      trim: true,
      default: "Administrator",
    },

    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: null,
    },

    password_hash: {
      type: String,
      required: true,
    },

    mustChangePassword: {
      type: Boolean,
      default: false,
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

    resetOtpHash: {
      type: String,
      default: null,
    },

    resetOtpExpires: {
      type: Date,
      default: null,
    },

    resetOtpAttempts: {
      type: Number,
      default: 0,
    },

    resetTokenHash: {
      type: String,
      default: null,
    },

    resetTokenExpires: {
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

adminSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: "string" } },
  },
);

export const Admin = mongoose.model<IAdmin>("Admin", adminSchema);
