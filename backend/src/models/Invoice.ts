import mongoose, { Document, Schema } from "mongoose";
import type { PricingModel } from "./Plan";

export type InvoiceStatus = "pending" | "paid" | "rejected" | "demo_pending";

export interface IInvoice extends Document {
  invoice_id: string;
  org_id: string;
  subscription_id: string;
  payment_id: string;
  plan_code: string;
  plan_name: string;
  pricing_model: PricingModel;
  employee_count: number;
  amount: number | null;
  amount_display: string;
  currency: string;
  status: InvoiceStatus;
  is_demo: boolean;
  issued_at: Date;
  paid_at: Date | null;
  period_start: Date | null;
  period_end: Date | null;
}

const invoiceSchema = new Schema<IInvoice>(
  {
    invoice_id: {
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
    payment_id: {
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
    plan_name: {
      type: String,
      required: true,
      trim: true,
    },
    pricing_model: {
      type: String,
      enum: ["fixed", "per_employee"],
      default: "fixed",
    },
    employee_count: {
      type: Number,
      default: 0,
      min: 0,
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
      uppercase: true,
    },
    status: {
      type: String,
      enum: ["pending", "paid", "rejected", "demo_pending"],
      default: "pending",
      index: true,
    },
    is_demo: {
      type: Boolean,
      default: false,
    },
    issued_at: {
      type: Date,
      default: Date.now,
    },
    paid_at: {
      type: Date,
      default: null,
    },
    period_start: {
      type: Date,
      default: null,
    },
    period_end: {
      type: Date,
      default: null,
    },
  },
  {
    versionKey: false,
  },
);

export const Invoice =
  mongoose.models.Invoice ||
  mongoose.model<IInvoice>("Invoice", invoiceSchema, "invoices");
