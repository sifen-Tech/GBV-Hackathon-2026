import mongoose, { Document, Schema } from "mongoose";

export interface ITranslationCache extends Document {
  cacheKey: string;
  targetLang: string;
  detectedSourceLang: string;
  translatedText: string;
  createdAt: Date;
}

const translationCacheSchema = new Schema<ITranslationCache>(
  {
    cacheKey: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    targetLang: {
      type: String,
      required: true,
      trim: true,
    },
    detectedSourceLang: {
      type: String,
      required: true,
      trim: true,
    },
    translatedText: {
      type: String,
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const TranslationCache = mongoose.model<ITranslationCache>(
  "TranslationCache",
  translationCacheSchema,
);
