import mongoose, { Document, Schema } from "mongoose";

export type KoraVideoCategory =
  | "food"
  | "travel"
  | "comedy"
  | "education"
  | "sports"
  | "fashion"
  | "daily";

export interface IKoraVideo extends Document {
  id: string;
  title: string;
  caption: string;
  category: KoraVideoCategory;
  file_name?: string;
  cloudinary_public_id?: string;
  cloudinary_secure_url?: string;
  mime_type: "video/mp4" | "video/webm";
  published: boolean;
  deletion_pending: boolean;
  created_at: Date;
  updated_at: Date;
}

const koraVideoSchema = new Schema<IKoraVideo>(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    caption: { type: String, default: "", trim: true, maxlength: 500 },
    category: {
      type: String,
      enum: ["food", "travel", "comedy", "education", "sports", "fashion", "daily"],
      required: true,
    },
    file_name: { type: String, unique: true, sparse: true },
    cloudinary_public_id: { type: String, trim: true, unique: true, sparse: true },
    cloudinary_secure_url: { type: String, trim: true },
    mime_type: { type: String, enum: ["video/mp4", "video/webm"], required: true },
    published: { type: Boolean, default: false, index: true },
    deletion_pending: { type: Boolean, default: false, index: true },
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
  },
);

koraVideoSchema.index({ published: 1, created_at: -1 });

export default mongoose.models.KoraVideo ||
  mongoose.model<IKoraVideo>("KoraVideo", koraVideoSchema);
