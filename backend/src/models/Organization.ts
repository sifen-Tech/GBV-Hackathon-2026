import mongoose, { Document, Schema } from "mongoose";

export const ORGANIZATION_TYPES = [
  "ngo",
  "company",
  "hospital",
  "university",
  "government_body",
  "other",
] as const;

export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export const ORGANIZATION_APPROVAL_STATUSES = [
  "pending_approval",
  "approved",
  "rejected",
  "info_requested",
  "suspended",
] as const;

export type OrganizationApprovalStatus =
  (typeof ORGANIZATION_APPROVAL_STATUSES)[number];

export interface IOrganization extends Document {
  org_id: string;
  name: string;
  type: OrganizationType;
  contact_person_enc: string;
  contact_position_enc: string | null;
  contact_email_enc: string;
  contact_email_hash: string;
  email_verified: boolean;
  email_verification_code_hash: string | null;
  email_verification_expires: Date | null;
  email_verification_attempts: number;
  phone_enc: string;
  address_enc: string | null;
  city_enc: string;
  country_enc: string;
  approximate_employees: number;
  website_enc: string | null;
  description_enc: string | null;
  registration_number_enc: string | null;
  privacy_agreement_accepted_at: Date;
  privacy_agreement_text: string;
  password_hash: string;
  mustChangePassword: boolean;
  active: boolean;
  approval_status: OrganizationApprovalStatus;
  approval_note: string | null;
  reviewed_by_admin_id: string | null;
  reviewed_at: Date | null;
  suspension_reason: string | null;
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

const organizationSchema = new Schema<IOrganization>(
  {
    org_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    type: {
      type: String,
      enum: ORGANIZATION_TYPES,
      required: true,
    },
    contact_person_enc: {
      type: String,
      required: true,
    },
    contact_position_enc: {
      type: String,
      default: null,
    },
    contact_email_enc: {
      type: String,
      required: true,
    },
    contact_email_hash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    email_verified: {
      type: Boolean,
      default: false,
    },
    email_verification_code_hash: {
      type: String,
      default: null,
    },
    email_verification_expires: {
      type: Date,
      default: null,
    },
    email_verification_attempts: {
      type: Number,
      default: 0,
    },
    phone_enc: {
      type: String,
      required: true,
    },
    address_enc: {
      type: String,
      default: null,
    },
    city_enc: {
      type: String,
      required: true,
    },
    country_enc: {
      type: String,
      required: true,
    },
    approximate_employees: {
      type: Number,
      required: true,
      min: 1,
    },
    website_enc: {
      type: String,
      default: null,
    },
    description_enc: {
      type: String,
      default: null,
    },
    registration_number_enc: {
      type: String,
      default: null,
    },
    privacy_agreement_accepted_at: {
      type: Date,
      required: true,
    },
    privacy_agreement_text: {
      type: String,
      required: true,
    },
    password_hash: {
      type: String,
      required: true,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    active: {
      type: Boolean,
      default: true,
    },
    approval_status: {
      type: String,
      enum: ORGANIZATION_APPROVAL_STATUSES,
      default: "pending_approval",
      index: true,
    },
    approval_note: {
      type: String,
      default: null,
    },
    reviewed_by_admin_id: {
      type: String,
      default: null,
    },
    reviewed_at: {
      type: Date,
      default: null,
    },
    suspension_reason: {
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
    versionKey: false,
  },
);

export const Organization = mongoose.model<IOrganization>(
  "Organization",
  organizationSchema,
  "organizations",
);
