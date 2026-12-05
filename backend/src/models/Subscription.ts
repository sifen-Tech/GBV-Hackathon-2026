import mongoose, { Document, Schema } from "mongoose";
import type { PlanEntitlement, BillingPeriod, PricingModel } from "./Plan";

export const SUBSCRIPTION_STATES = [
  "pending_payment",
  "active",
  "past_due",
  "expired",
  "suspended",
] as const;

export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

export interface ISubscription extends Document {
  subscription_id: string;
  org_id: string;
  plan_code: string;
  plan_name: string;
  pricing_model: PricingModel;
  unit_price: number | null;
  computed_amount: number | null;
  currency: string;
  seat_count_billed: number;
  billing_period: BillingPeriod;
  seat_limit: number;
  seats_used: number;
  entitlements: PlanEntitlement[];
  status: SubscriptionState;
  previous_status: SubscriptionState | null;
  current_period_start: Date | null;
  current_period_end: Date | null;
  access_epoch: number;
  created_at: Date;
  updated_at: Date;
}

const subscriptionSchema = new Schema<ISubscription>(
  {
    subscription_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    org_id: {
      type: String,
      required: true,
      unique: true,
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
    unit_price: {
      type: Number,
      default: null,
      min: 0,
    },
    computed_amount: {
      type: Number,
      default: null,
      min: 0,
    },
    currency: {
      type: String,
      default: "ETB",
      uppercase: true,
      trim: true,
    },
    seat_count_billed: {
      type: Number,
      default: 0,
      min: 0,
    },
    billing_period: {
      type: String,
      enum: ["monthly", "quarterly", "annual"],
      default: "monthly",
    },
    seat_limit: {
      type: Number,
      required: true,
      min: 1,
    },
    seats_used: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    entitlements: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: SUBSCRIPTION_STATES,
      required: true,
      default: "pending_payment",
      index: true,
    },
    previous_status: {
      type: String,
      enum: [...SUBSCRIPTION_STATES, null],
      default: null,
    },
    current_period_start: {
      type: Date,
      default: null,
    },
    current_period_end: {
      type: Date,
      default: null,
      index: true,
    },
    access_epoch: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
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

export const Subscription = mongoose.model<ISubscription>(
  "Subscription",
  subscriptionSchema,
  "subscriptions",
);
