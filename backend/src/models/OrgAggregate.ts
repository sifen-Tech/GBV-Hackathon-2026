import mongoose, { Document, Schema } from "mongoose";

export interface ISuppressedMetric {
  value: number | null;
  suppressed: boolean;
  display: string;
}

export interface ITopicViewAggregate {
  topic: string;
  views: ISuppressedMetric;
}

export interface IOrgAggregate extends Document {
  org_id: string;
  cadence: "weekly" | "monthly";
  period_label: string;
  min_group_size: number;
  suppressed_all: boolean;
  seats_purchased: number;
  invitations_sent: ISuppressedMetric;
  accounts_activated: ISuppressedMetric;
  awareness_views_by_topic: ITopicViewAggregate[];
  training_completion_rate: {
    value: number | null;
    suppressed: boolean;
    display: string;
    status: "coming_soon" | "available";
  };
  overall_engagement: {
    tier: "low" | "moderate" | "high" | "suppressed";
    score_rounded: number | null;
    suppressed: boolean;
    display: string;
  };
  batch_computed_period: string;
}

const suppressedMetricSchema = new Schema<ISuppressedMetric>(
  {
    value: { type: Number, default: null },
    suppressed: { type: Boolean, required: true, default: true },
    display: { type: String, required: true },
  },
  { _id: false },
);

const orgAggregateSchema = new Schema<IOrgAggregate>(
  {
    org_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    cadence: {
      type: String,
      enum: ["weekly", "monthly"],
      required: true,
      default: "weekly",
    },
    period_label: {
      type: String,
      required: true,
      trim: true,
    },
    min_group_size: {
      type: Number,
      required: true,
      default: 10,
    },
    suppressed_all: {
      type: Boolean,
      required: true,
      default: true,
    },
    seats_purchased: {
      type: Number,
      required: true,
      default: 0,
    },
    invitations_sent: {
      type: suppressedMetricSchema,
      required: true,
    },
    accounts_activated: {
      type: suppressedMetricSchema,
      required: true,
    },
    awareness_views_by_topic: {
      type: [
        {
          topic: { type: String, required: true },
          views: { type: suppressedMetricSchema, required: true },
        },
      ],
      default: [],
      _id: false,
    },
    training_completion_rate: {
      type: {
        value: { type: Number, default: null },
        suppressed: { type: Boolean, required: true, default: true },
        display: { type: String, required: true },
        status: {
          type: String,
          enum: ["coming_soon", "available"],
          default: "coming_soon",
        },
      },
      required: true,
      _id: false,
    },
    overall_engagement: {
      type: {
        tier: {
          type: String,
          enum: ["low", "moderate", "high", "suppressed"],
          default: "suppressed",
        },
        score_rounded: { type: Number, default: null },
        suppressed: { type: Boolean, required: true, default: true },
        display: { type: String, required: true },
      },
      required: true,
      _id: false,
    },
    batch_computed_period: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: false,
    versionKey: false,
  },
);

orgAggregateSchema.index(
  { org_id: 1, cadence: 1, period_label: 1 },
  { unique: true },
);

export const OrgAggregate = mongoose.model<IOrgAggregate>(
  "OrgAggregate",
  orgAggregateSchema,
  "org_aggregates",
);
