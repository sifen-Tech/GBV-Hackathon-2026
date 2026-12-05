import mongoose, { Document, Schema } from "mongoose";
import { AUDIT_ACTIONS, AuditAction } from "../modules/civic/constants";

export interface IAuditLog extends Document {
  actorId: string;
  action: AuditAction;
  targetType: string;
  targetId: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    action: {
      type: String,
      enum: AUDIT_ACTIONS,
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      required: true,
      trim: true,
    },
    targetId: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

export const AuditLog = mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
