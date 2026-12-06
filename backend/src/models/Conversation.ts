import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";

export type AdvisorType = "medical" | "legal" | "psychological";
export type SupportedLanguage = "en" | "am" | "om" | "ti";

export type MessageType = "text" | "audio";

export interface IAudioMetadata {
  storage_key: string;
  duration_ms: number;
  mime_type: string;
  size_bytes: number;
}

export interface IMessage {
  message_id: string;
  sender: "user" | "advisor";
  type?: MessageType;
  text: string;
  audio?: IAudioMetadata | null;
  timestamp: Date;
  edited: boolean;
  deleted: boolean;
  deleted_at?: Date | null;
  deleted_for_user?: boolean;
  deleted_for_advisor?: boolean;
  seen_at?: Date | null;
  delivered_at?: Date | null;
  deleted_for_everyone?: boolean;

  // Voice notes must be excluded from any future shared-context feature by default.
  exclude_from_shared_context?: boolean;

  // Message this message is replying to
  reply_to?: string | null;
}

export interface IRecommendation {
  facility_id: string;
  facility_name: string;
  location: string;
  contact: string;
  notes: string;
}

export interface IRagHandoffContext {
  rag_conversation_id: string;
  consent_given: boolean;
  consented_at: Date;
  consent_scope: "none" | "summary" | "selected_messages";
  shared_summary?: string;
}

export interface ISharedAdvisorContext {
  share_id: string;
  source_advisor_types: AdvisorType[];
  selected_information_ids: string[];
  shared_content: string;
  user_consent: boolean;
  shared_at: Date;
}

export interface IConversation extends Document {
  conversation_id: string;
  session_id: string;
  advisor_id: string;
  advisor_type: AdvisorType;
  preferred_language?: SupportedLanguage;
  encryption_version?: string;
  urgent: boolean;
  hidden_for_user: boolean;
  hidden_for_advisor: boolean;
  blocked_by_advisor?: boolean;
  blocked_at?: Date | null;
  blocked_reason?: string;
  created_at: Date;
  messages: IMessage[];
  recommendation: IRecommendation | null;
  suggested_advisor_types: AdvisorType[];
  rag_handoff?: IRagHandoffContext | null;
  shared_advisor_contexts?: ISharedAdvisorContext[];
}

const AudioSchema = new Schema<IAudioMetadata>(
  {
    storage_key: {
      type: String,
      required: true,
    },
    duration_ms: {
      type: Number,
      required: true,
      min: 1,
      max: 120000,
    },
    mime_type: {
      type: String,
      required: true,
    },
    size_bytes: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  { _id: false },
);

const stripPrivateAudioFields = (_doc: unknown, ret: Record<string, any>) => {
  if (ret.audio && typeof ret.audio === "object") {
    const { storage_key: _omitted, ...safeAudio } = ret.audio;
    ret.audio = ret.deleted ? undefined : safeAudio;
  }
  return ret;
};

const MessageSchema = new Schema<IMessage>(
  {
    // Every new message gets an id automatically.
    message_id: {
      type: String,
      default: () => randomUUID(),
    },

    sender: {
      type: String,
      enum: ["user", "advisor"],
      required: true,
    },

    type: {
      type: String,
      enum: ["text", "audio"],
      default: "text",
    },

    text: {
      type: String,
      trim: true,
      default: "",
      required: function (this: { type?: MessageType; deleted?: boolean }) {
        return (this.type ?? "text") === "text" && !this.deleted;
      },
    },

    audio: {
      type: AudioSchema,
      default: undefined,
    },

    timestamp: {
      type: Date,
      default: Date.now,
    },

    edited: {
      type: Boolean,
      default: false,
    },

    deleted: {
      type: Boolean,
      default: false,
    },

    deleted_at: {
      type: Date,
      default: null,
    },

    deleted_for_user: {
      type: Boolean,
      default: false,
    },

    deleted_for_advisor: {
      type: Boolean,
      default: false,
    },

    seen_at: {
      type: Date,
      default: null,
    },

    delivered_at: {
      type: Date,
      default: null,
    },

    deleted_for_everyone: {
      type: Boolean,
      default: false,
    },

    exclude_from_shared_context: {
      type: Boolean,
      default: function (this: { type?: MessageType }) {
        return this.type === "audio";
      },
    },

    // ID of the message being replied to.
    // null means this is a normal message.
    reply_to: {
      type: String,
      default: null,
    },
  },
  {
    _id: false,
    toJSON: { transform: stripPrivateAudioFields },
    toObject: { transform: stripPrivateAudioFields },
  },
);

const recommendationSchema = new Schema<IRecommendation>(
  {
    facility_id: {
      type: String,
      required: false,
    },

    facility_name: {
      type: String,
      required: true,
    },

    location: {
      type: String,
      required: true,
    },

    contact: {
      type: String,
      required: true,
    },

    // Notes are optional.
    notes: {
      type: String,
      required: false,
      default: "",
    },
  },
  { _id: false },
);

const conversationSchema = new Schema<IConversation>({
  conversation_id: {
    type: String,
    required: true,
    unique: true,
  },

  session_id: {
    type: String,
    required: true,
  },

  advisor_id: {
    type: String,
    required: true,
  },

  advisor_type: {
    type: String,
    enum: ["medical", "legal", "psychological"],
    default: "medical",
  },

  preferred_language: {
    type: String,
    enum: ["en", "am", "om", "ti"],
    default: "en",
  },

  encryption_version: {
    type: String,
    default: "v1",
  },

  urgent: {
    type: Boolean,
    default: false,
  },

  hidden_for_user: {
    type: Boolean,
    default: false,
  },

  hidden_for_advisor: {
    type: Boolean,
    default: false,
  },

  blocked_by_advisor: {
    type: Boolean,
    default: false,
  },

  blocked_at: {
    type: Date,
    default: null,
  },

  blocked_reason: {
    type: String,
    default: "",
  },

  created_at: {
    type: Date,
    default: Date.now,
  },

  messages: {
    type: [MessageSchema],
    default: [],
  },

  recommendation: {
    type: recommendationSchema,
    default: null,
  },

  suggested_advisor_types: {
    type: [String],
    enum: ["medical", "legal", "psychological"],
    default: [],
  },

  rag_handoff: {
    type: new Schema<IRagHandoffContext>(
      {
        rag_conversation_id: { type: String, required: true },
        consent_given: { type: Boolean, required: true },
        consented_at: { type: Date, required: true },
        consent_scope: {
          type: String,
          enum: ["none", "summary", "selected_messages"],
          default: "none",
        },
        shared_summary: { type: String, default: "" },
      },
      { _id: false },
    ),
    default: null,
  },

  shared_advisor_contexts: {
    type: [
      new Schema<ISharedAdvisorContext>(
        {
          share_id: { type: String, required: true },
          source_advisor_types: {
            type: [String],
            enum: ["medical", "legal", "psychological"],
            default: [],
          },
          selected_information_ids: { type: [String], default: [] },
          shared_content: { type: String, required: true },
          user_consent: { type: Boolean, required: true },
          shared_at: { type: Date, default: Date.now },
        },
        { _id: false },
      ),
    ],
    default: [],
  },
});

// Indexes so dashboard queries stay fast.
conversationSchema.index({ session_id: 1, hidden_for_user: 1 });
conversationSchema.index({ advisor_id: 1, hidden_for_advisor: 1 });

export default mongoose.models.Conversation ||
  mongoose.model<IConversation>(
    "Conversation",
    conversationSchema,
    "conversations",
  );
