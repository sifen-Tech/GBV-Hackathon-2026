import mongoose, { Document, Schema } from "mongoose";

export const PLAN_ENTITLEMENTS = [
  "employee_access",
  "awareness_resources",
  "training",
  "organizational_reports",
  "additional_training",
  "analytics",
  "dedicated_org_support",
] as const;

export type PlanEntitlement = (typeof PLAN_ENTITLEMENTS)[number];

export const BILLING_PERIODS = ["monthly", "quarterly", "annual"] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

export const PRICING_MODELS = ["fixed", "per_employee"] as const;
export type PricingModel = (typeof PRICING_MODELS)[number];

export interface IPlan extends Document {
  code: string;
  name: string;
  description: string;
  pricing_model: PricingModel;
  price_amount: number | null;
  price_display: string;
  currency: string;
  billing_period: BillingPeriod;
  duration_days: number | null;
  seat_limit: number;
  entitlements: PlanEntitlement[];
  active: boolean;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

const planSchema = new Schema<IPlan>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    pricing_model: {
      type: String,
      enum: PRICING_MODELS,
      required: true,
      default: "fixed",
    },
    price_amount: {
      type: Number,
      default: null,
      min: 0,
    },
    price_display: {
      type: String,
      required: true,
      default: "SET_PRICE",
      trim: true,
    },
    currency: {
      type: String,
      required: true,
      default: "ETB",
      uppercase: true,
      trim: true,
    },
    billing_period: {
      type: String,
      enum: BILLING_PERIODS,
      required: true,
      default: "monthly",
    },
    duration_days: {
      type: Number,
      default: null,
      min: 1,
      max: 1825,
    },
    seat_limit: {
      type: Number,
      required: true,
      min: 1,
    },
    entitlements: {
      type: [String],
      enum: PLAN_ENTITLEMENTS,
      required: true,
      default: [],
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
    versionKey: false,
  },
);

export const Plan = mongoose.model<IPlan>("Plan", planSchema, "plans");
