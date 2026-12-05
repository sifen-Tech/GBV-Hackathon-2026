import mongoose, { Document, Schema } from "mongoose";

export type InviteMethod = "email" | "employee_id" | "link";
export type InviteStatus = "pending" | "redeemed" | "expired" | "revoked";

/**
 * Privacy-by-design invitation record:
 * - Tokens and employee IDs are stored ONLY as cryptographic hashes.
 * - Invited emails are stored encrypted (`email_enc`) ONLY while pending and
 *   DELETED (`null`) immediately upon redemption or expiration.
 * - Never stores account_id, safelink_id, redeemer, or a precise redemption timestamp.
 */
export interface IOrganizationInvite extends Document {
  invite_id: string;
  org_id: string;
  method: InviteMethod;
  token_hash: string | null;
  employee_id_hash: string | null;
  email_enc: string | null;
  email_hash: string | null;
  max_uses: number;
  uses_count: number;
  status: InviteStatus;
  expires_at: Date;
  created_coarse: string;
}

const organizationInviteSchema = new Schema<IOrganizationInvite>(
  {
    invite_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    org_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    method: {
      type: String,
      enum: ["email", "employee_id", "link"],
      required: true,
      index: true,
    },
    token_hash: {
      type: String,
      default: null,
    },
    employee_id_hash: {
      type: String,
      default: null,
    },
    email_enc: {
      type: String,
      default: null,
    },
    email_hash: {
      type: String,
      default: null,
    },
    max_uses: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    uses_count: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ["pending", "redeemed", "expired", "revoked"],
      required: true,
      default: "pending",
      index: true,
    },
    expires_at: {
      type: Date,
      required: true,
      index: true,
    },
    created_coarse: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  },
);

organizationInviteSchema.index(
  { token_hash: 1 },
  {
    unique: true,
    partialFilterExpression: { token_hash: { $type: "string" } },
  },
);

organizationInviteSchema.index(
  { org_id: 1, employee_id_hash: 1 },
  {
    unique: true,
    partialFilterExpression: {
      employee_id_hash: { $type: "string" },
      status: "pending",
    },
  },
);

export const OrganizationInvite = mongoose.model<IOrganizationInvite>(
  "OrganizationInvite",
  organizationInviteSchema,
  "organization_invites",
);
