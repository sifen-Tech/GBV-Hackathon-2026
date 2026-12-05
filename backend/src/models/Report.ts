import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";
import type {
  IncidentCategory,
  ScreeningOutcome,
  YesNoNotSure,
} from "../services/reportScreening";

export type ReportType = "urgent" | "normal";
export type ReportMethod = "urgent_form" | "form" | "chat" | "letter";
export type ReporterRole = "survivor" | "witness" | "on_behalf" | "other";
export type ReportStatus =
  | "Submitted"
  | "Received"
  | "Under Review"
  | "Additional Information Requested"
  | "Referred"
  | "Closed";

export type EvidenceCategory = "image" | "audio" | "video" | "document";

export interface IReportAttachment {
  attachment_id: string;
  display_name: string;
  mime_type: string;
  category: EvidenceCategory;
  size_bytes: number;
  storage_key: string;
  exif_stripped: boolean;
  uploaded_at: Date;
}

export interface IReportScreeningRecord {
  answers: {
    q1_category: IncidentCategory;
    q2_unwanted_or_harmful: YesNoNotSure;
    q3_force_or_power_abuse: YesNoNotSure;
    q4_gender_connected: YesNoNotSure;
    q5_safety_dignity_impact: YesNoNotSure;
    q6_brief_description?: string;
  };
  outcome: Exclude<ScreeningOutcome, "not_within_scope">;
  evaluated_at: Date;
}

export interface IReportStatusHistoryEntry {
  status: ReportStatus;
  changed_by_role: "survivor" | "reviewer" | "system";
  changed_by_id: string;
  note?: string;
  changed_at: Date;
}

export interface IInternalReviewerAction {
  action_id: string;
  reviewer_id: string;
  note: string;
  created_at: Date;
}

export interface IUrgentGpsLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: Date;
}

export interface IReport extends Document {
  report_id: string;
  reference_number: string;
  safelink_id: string;
  type: ReportType;
  method: ReportMethod;
  reporter_role: ReporterRole;
  reporter_role_other?: string;
  screening?: IReportScreeningRecord | null;
  content: {
    // Urgent form fields
    short_message?: string;
    location_text?: string;
    preferred_safe_contact?: string;

    // Structured form fields
    what_happened?: string;
    where?: string;
    when_text?: string;
    when_type?: "exact" | "approximate";
    who_involved?: string;
    additional_details?: string;

    // Written letter fields
    letter_title?: string;
    letter_body?: string;

    // Chat report summary
    chat_summary?: string;
  };
  attachments: IReportAttachment[];
  gps_location?: IUrgentGpsLocation | null;
  status: ReportStatus;
  urgent: boolean;
  needs_human_review: boolean;
  assigned_reviewer_id: string | null;
  claimed_at: Date | null;
  submitted_at: Date;
  referral_info?: {
    service_name: string;
    notes: string;
    referred_at: Date;
  } | null;
  status_history: IReportStatusHistoryEntry[];
  internal_actions: IInternalReviewerAction[];
  unread_for_user: number;
  last_reviewer_update_at: Date | null;
  last_user_reply_at: Date | null;
}

const stripStorageKeyTransform = (_doc: unknown, ret: Record<string, any>) => {
  if (ret.storage_key) {
    delete ret.storage_key;
  }
  return ret;
};

export const ReportAttachmentSchema = new Schema<IReportAttachment>(
  {
    attachment_id: {
      type: String,
      default: () => randomUUID(),
    },
    display_name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    mime_type: {
      type: String,
      required: true,
    },
    category: {
      type: String,
      enum: ["image", "audio", "video", "document"],
      required: true,
    },
    size_bytes: {
      type: Number,
      required: true,
      min: 1,
    },
    storage_key: {
      type: String,
      required: true,
    },
    exif_stripped: {
      type: Boolean,
      default: false,
    },
    uploaded_at: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: false,
    toJSON: { transform: stripStorageKeyTransform },
    toObject: { transform: stripStorageKeyTransform },
  },
);

const ScreeningSchema = new Schema<IReportScreeningRecord>(
  {
    answers: {
      q1_category: {
        type: String,
        enum: [
          "physical_violence",
          "sexual_violence",
          "emotional_abuse",
          "economic_abuse",
          "gender_discrimination",
          "something_else",
        ],
        required: true,
      },
      q2_unwanted_or_harmful: {
        type: String,
        enum: ["yes", "no", "not_sure"],
        required: true,
      },
      q3_force_or_power_abuse: {
        type: String,
        enum: ["yes", "no", "not_sure"],
        required: true,
      },
      q4_gender_connected: {
        type: String,
        enum: ["yes", "no", "not_sure"],
        required: true,
      },
      q5_safety_dignity_impact: {
        type: String,
        enum: ["yes", "no", "not_sure"],
        required: true,
      },
      q6_brief_description: {
        type: String,
        default: "",
        maxlength: 2000,
      },
    },
    outcome: {
      type: String,
      enum: ["potential_gbv", "unclear"],
      required: true,
    },
    evaluated_at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const StatusHistorySchema = new Schema<IReportStatusHistoryEntry>(
  {
    status: {
      type: String,
      enum: [
        "Submitted",
        "Received",
        "Under Review",
        "Additional Information Requested",
        "Referred",
        "Closed",
      ],
      required: true,
    },
    changed_by_role: {
      type: String,
      enum: ["survivor", "reviewer", "system"],
      required: true,
    },
    changed_by_id: {
      type: String,
      required: true,
    },
    note: {
      type: String,
      default: "",
      maxlength: 1000,
    },
    changed_at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const InternalActionSchema = new Schema<IInternalReviewerAction>(
  {
    action_id: {
      type: String,
      default: () => randomUUID(),
    },
    reviewer_id: {
      type: String,
      required: true,
    },
    note: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },
    created_at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const UrgentGpsLocationSchema = new Schema<IUrgentGpsLocation>(
  {
    latitude: { type: Number, required: true, min: -90, max: 90 },
    longitude: { type: Number, required: true, min: -180, max: 180 },
    accuracy: { type: Number, required: true, min: 0, max: 1_000_000 },
    timestamp: { type: Date, required: true },
  },
  { _id: false },
);

const reportSchema = new Schema<IReport>(
  {
    report_id: {
      type: String,
      required: true,
      unique: true,
      default: () => randomUUID(),
    },
    reference_number: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    safelink_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ["urgent", "normal"],
      required: true,
    },
    method: {
      type: String,
      enum: ["urgent_form", "form", "chat", "letter"],
      required: true,
    },
    reporter_role: {
      type: String,
      enum: ["survivor", "witness", "on_behalf", "other"],
      required: true,
      default: "survivor",
    },
    reporter_role_other: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },
    screening: {
      type: ScreeningSchema,
      default: null,
    },
    content: {
      short_message: { type: String, default: "", trim: true, maxlength: 4000 },
      location_text: { type: String, default: "", trim: true, maxlength: 400 },
      preferred_safe_contact: {
        type: String,
        default: "",
        trim: true,
        maxlength: 300,
      },
      what_happened: { type: String, default: "", trim: true, maxlength: 10000 },
      where: { type: String, default: "", trim: true, maxlength: 500 },
      when_text: { type: String, default: "", trim: true, maxlength: 200 },
      when_type: {
        type: String,
        enum: ["exact", "approximate"],
        default: "approximate",
      },
      who_involved: { type: String, default: "", trim: true, maxlength: 1000 },
      additional_details: {
        type: String,
        default: "",
        trim: true,
        maxlength: 5000,
      },
      letter_title: { type: String, default: "", trim: true, maxlength: 200 },
      letter_body: { type: String, default: "", trim: true, maxlength: 15000 },
      chat_summary: { type: String, default: "", trim: true, maxlength: 4000 },
    },
    attachments: {
      type: [ReportAttachmentSchema],
      default: [],
    },
    gps_location: {
      type: UrgentGpsLocationSchema,
      default: null,
    },
    status: {
      type: String,
      enum: [
        "Submitted",
        "Received",
        "Under Review",
        "Additional Information Requested",
        "Referred",
        "Closed",
      ],
      default: "Submitted",
      index: true,
    },
    urgent: {
      type: Boolean,
      default: false,
      index: true,
    },
    needs_human_review: {
      type: Boolean,
      default: false,
    },
    assigned_reviewer_id: {
      type: String,
      default: null,
      index: true,
    },
    claimed_at: {
      type: Date,
      default: null,
    },
    submitted_at: {
      type: Date,
      default: Date.now,
      index: true,
    },
    referral_info: {
      service_name: { type: String, default: "", trim: true, maxlength: 200 },
      notes: { type: String, default: "", trim: true, maxlength: 1000 },
      referred_at: { type: Date, default: null },
    },
    status_history: {
      type: [StatusHistorySchema],
      default: [],
    },
    internal_actions: {
      type: [InternalActionSchema],
      default: [],
    },
    unread_for_user: {
      type: Number,
      default: 0,
      min: 0,
    },
    last_reviewer_update_at: {
      type: Date,
      default: null,
    },
    last_user_reply_at: {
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

reportSchema.index({ assigned_reviewer_id: 1, urgent: -1, submitted_at: 1 });
reportSchema.index({ safelink_id: 1, submitted_at: -1 });
reportSchema.index({ assigned_reviewer_id: 1, status: 1 });

export const Report =
  mongoose.models.Report ||
  mongoose.model<IReport>("Report", reportSchema, "reports");
