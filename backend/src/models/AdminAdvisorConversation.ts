import mongoose, { Document, Model, Schema } from "mongoose";

export type AdminAdvisorMessageType = "text" | "audio";

export interface IAdminAdvisorAudioMetadata {
  storage_key: string;
  duration_ms: number;
  mime_type: string;
  size_bytes: number;
}

export interface IAdminAdvisorMessage {
  message_id: string;
  sender: "admin" | "advisor";
  type?: AdminAdvisorMessageType;
  text: string;
  audio?: IAdminAdvisorAudioMetadata | null;
  timestamp: Date;

  edited?: boolean;
  replyTo?: {
    message_id: string;
    text: string;
    sender: "admin" | "advisor";
  };

  // Kept for backward compatibility with existing messages
  deleted?: boolean;

  // Delete only for the admin who deleted the message
  deletedForAdmin?: boolean;

  // Delete only for the advisor who deleted the message
  deletedForAdvisor?: boolean;

  // Delete for everyone in the conversation
  deletedForEveryone?: boolean;

  exclude_from_shared_context?: boolean;

  deliveredAt?: Date;
  readAt?: Date;
}

export interface IAdminAdvisorConversation extends Document {
  conversation_id: string;
  admin_id: string;
  advisor_id: string;
  encryption_version?: string;

  // Hide the whole conversation from one side without
  // deleting the conversation or its messages from MongoDB.
  deletedForAdmin?: boolean;
  deletedForAdvisor?: boolean;

  messages: IAdminAdvisorMessage[];

  createdAt: Date;
  updatedAt: Date;
}

const replyToSchema = new Schema<IAdminAdvisorMessage["replyTo"]>(
  {
    message_id: String,
    text: String,
    sender: {
      type: String,
      enum: ["admin", "advisor"],
    },
  },
  { _id: false },
);

const audioSchema = new Schema<IAdminAdvisorAudioMetadata>(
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
    ret.audio =
      ret.deleted || ret.deletedForEveryone ? undefined : safeAudio;
  }
  return ret;
};

const messageSchema = new Schema<IAdminAdvisorMessage>(
  {
    message_id: {
      type: String,
      required: true,
      trim: true,
    },
    sender: {
      type: String,
      enum: ["admin", "advisor"],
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
      required: function (this: {
        type?: AdminAdvisorMessageType;
        deleted?: boolean;
        deletedForEveryone?: boolean;
      }) {
        return (
          (this.type ?? "text") === "text" &&
          !this.deleted &&
          !this.deletedForEveryone
        );
      },
    },
    audio: {
      type: audioSchema,
      default: undefined,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      required: true,
    },
    edited: {
      type: Boolean,
      default: false,
    },
    deleted: {
      type: Boolean,
      default: false,
    },
    deletedForAdmin: {
      type: Boolean,
      default: false,
    },
    deletedForAdvisor: {
      type: Boolean,
      default: false,
    },
    deletedForEveryone: {
      type: Boolean,
      default: false,
    },
    exclude_from_shared_context: {
      type: Boolean,
      default: function (this: { type?: AdminAdvisorMessageType }) {
        return this.type === "audio";
      },
    },
    deliveredAt: {
      type: Date,
      default: undefined,
    },
    readAt: {
      type: Date,
      default: undefined,
    },
    replyTo: {
      type: replyToSchema,
      default: undefined,
    },
  },
  {
    _id: false,
    toJSON: { transform: stripPrivateAudioFields },
    toObject: { transform: stripPrivateAudioFields },
  },
);

const adminAdvisorConversationSchema = new Schema<IAdminAdvisorConversation>(
  {
    conversation_id: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    admin_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    advisor_id: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },

    /*
     * Hides the entire conversation only from Admin.
     * The MongoDB conversation remains.
     */
    deletedForAdmin: {
      type: Boolean,
      default: false,
    },

    /*
     * Hides the entire conversation only from Advisor.
     * The MongoDB conversation remains.
     */
    deletedForAdvisor: {
      type: Boolean,
      default: false,
    },

    encryption_version: {
      type: String,
      default: "v1",
    },

    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    collection: "admin_advisor_conversations",
  },
);

adminAdvisorConversationSchema.index(
  { admin_id: 1, advisor_id: 1 },
  { unique: true },
);

const AdminAdvisorConversation: Model<IAdminAdvisorConversation> =
  mongoose.models.AdminAdvisorConversation ||
  mongoose.model<IAdminAdvisorConversation>(
    "AdminAdvisorConversation",
    adminAdvisorConversationSchema,
  );

export default AdminAdvisorConversation;
