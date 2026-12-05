import mongoose, { Document, Schema } from "mongoose";
import { ROLES, Role } from "../modules/civic/constants";

export interface IMemberRole extends Document {
  userId: string;
  role: Role;
  updatedBy?: string;
  createdAt: Date;
  updatedAt: Date;
}

const memberRoleSchema = new Schema<IMemberRole>(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ROLES,
      default: "user",
      required: true,
    },
    updatedBy: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true },
);

export const MemberRole = mongoose.model<IMemberRole>(
  "MemberRole",
  memberRoleSchema,
);
