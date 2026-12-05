import mongoose, { Document, Schema } from "mongoose";

export type PaymentProviderName = "manual_bank_transfer" | "gateway_stub";
export type PaymentStatus =
  | "pending_review"
  | "approved"
  | "rejected"
  | "webhook_pending";

export interface IPayment extends Document {
  payment_id: string;
  org_id: string;
  subscription_id: string;
  plan_code: string;
  provider: PaymentProviderName;
  idempotency_key: string;
  amount: number | null;
  amount_display: string;
  currency: string;
  status: PaymentStatus;
  transaction_reference: string;
  proof_storage_key: string | null;
  proof_mime_type: string | null;
  proof_display_name: string | null;
  proof_size_bytes: number | null;
  notes_enc: string | null;
  reviewed_by_admin_id: string | null;
  reviewed_at: Date | null;
  rejection_reason: string | null;
  provider_event_id: string | null;
  created_at: Date;
  updated_at: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    payment_id: {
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
    subscription_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    plan_code: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    provider: {
      type: String,
      enum: ["manual_bank_transfer", "gateway_stub"],
      required: true,
    },
    idempotency_key: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    amount: {
      type: Number,
      default: null,
    },
    amount_display: {
      type: String,
      required: true,
      default: "SET_PRICE",
    },
    currency: {
      type: String,
      required: true,
      default: "ETB",
    },
    status: {
      type: String,
      enum: ["pending_review", "approved", "rejected", "webhook_pending"],
      required: true,
      default: "pending_review",
      index: true,
    },
    transaction_reference: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    proof_storage_key: {
      type: String,
      default: null,
    },
    proof_mime_type: {
      type: String,
      default: null,
    },
    proof_display_name: {
      type: String,
      default: null,
    },
    proof_size_bytes: {
      type: Number,
      default: null,
    },
    notes_enc: {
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
    rejection_reason: {
      type: String,
      default: null,
    },
    provider_event_id: {
      type: String,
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

paymentSchema.index(
  { provider: 1, provider_event_id: 1 },
  {
    unique: true,
    partialFilterExpression: { provider_event_id: { $type: "string" } },
  },
);

export const Payment = mongoose.model<IPayment>(
  "Payment",
  paymentSchema,
  "payments",
);
