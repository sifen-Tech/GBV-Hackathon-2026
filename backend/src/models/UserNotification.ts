import mongoose, { Document, Schema } from "mongoose";
import { randomUUID } from "crypto";

export interface IUserNotification extends Document {
  notification_id: string;
  safelink_id: string;
  report_id: string;
  type: "report_update";
  read: boolean;
  created_at: Date;
}

const userNotificationSchema = new Schema<IUserNotification>(
  {
    notification_id: {
      type: String,
      required: true,
      unique: true,
      default: () => randomUUID(),
    },
    safelink_id: {
      type: String,
      required: true,
      index: true,
    },
    report_id: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ["report_update"],
      default: "report_update",
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    created_at: {
      type: Date,
      default: Date.now,
    },
  },
  { versionKey: false },
);

userNotificationSchema.index({ safelink_id: 1, read: 1, created_at: -1 });

export const UserNotification =
  mongoose.models.UserNotification ||
  mongoose.model<IUserNotification>(
    "UserNotification",
    userNotificationSchema,
    "user_notifications",
  );
