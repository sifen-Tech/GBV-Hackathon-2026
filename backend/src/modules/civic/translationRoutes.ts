import crypto from "crypto";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import { AwarenessPost } from "../../models/AwarenessPost";
import { CivicReport } from "../../models/CivicReport";
import { JusticeEntry } from "../../models/JusticeEntry";
import { TranslationCache } from "../../models/TranslationCache";
import { requireRole } from "./authAdapter";
import { createRateLimiter } from "./rateLimit";

export const publicTranslateRouter = Router();
export const adminTranslateRouter = Router();

const SUPPORTED_TARGET_LANGS = ["en", "am", "om", "ti"] as const;
type TargetLang = (typeof SUPPORTED_TARGET_LANGS)[number];

const LANG_NAMES: Record<TargetLang, string> = {
  en: "English",
  am: "Amharic",
  om: "Afaan Oromoo",
  ti: "Tigrinya",
};

const translateLimiter = createRateLimiter(60, 5 * 60 * 1000);

function makeCacheKey(text: string, targetLang: string): string {
  return crypto
    .createHash("sha256")
    .update(`${targetLang}::${text}`)
    .digest("hex");
}

async function resolveOriginalText(
  req: Request,
  isAdmin: boolean,
): Promise<{ ok: true; text: string; declaredSourceLang?: string } | { ok: false; status: number; message: string }> {
  const contentType = typeof req.body?.contentType === "string" ? req.body.contentType : "";
  const contentId = typeof req.body?.contentId === "string" ? req.body.contentId : "";
  const field = typeof req.body?.field === "string" ? req.body.field : "";

  if (contentType && contentId) {
    if (!mongoose.Types.ObjectId.isValid(contentId)) {
      return { ok: false, status: 400, message: "Invalid content ID." };
    }

    if (contentType === "justice") {
      const entry = await JusticeEntry.findById(contentId).lean();
      if (!entry || (!isAdmin && (!entry.verified || !entry.published))) {
        return { ok: false, status: 404, message: "Justice entry not found." };
      }
      const allowedFields = ["title", "summary", "decision", "sanction"] as const;
      if (!(allowedFields as readonly string[]).includes(field)) {
        return { ok: false, status: 400, message: "Invalid justice field." };
      }
      const text = String(entry[field as (typeof allowedFields)[number]] || "").trim();
      return { ok: true, text, declaredSourceLang: entry.originalLanguage };
    }

    if (contentType === "awareness") {
      const post = await AwarenessPost.findById(contentId).lean();
      if (!post) {
        return { ok: false, status: 404, message: "Awareness post not found." };
      }
      const text = field === "title" ? post.title : post.content;
      return { ok: true, text: String(text || "").trim(), declaredSourceLang: post.language };
    }

    if (contentType === "civic") {
      if (!isAdmin) {
        return { ok: false, status: 403, message: "Admin access required." };
      }
      const report = await CivicReport.findById(contentId).lean();
      if (!report) {
        return { ok: false, status: 404, message: "Civic report not found." };
      }
      const text = field === "reviewerNote" ? report.reviewerNote || "" : report.description;
      return { ok: true, text: String(text || "").trim(), declaredSourceLang: report.originalLanguage };
    }

    return { ok: false, status: 400, message: "Unsupported contentType." };
  }

  const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!rawText || rawText.length > 4000) {
    return { ok: false, status: 400, message: "Text must be between 1 and 4000 characters." };
  }
  return { ok: true, text: rawText };
}

async function translateWithGemini(
  text: string,
  targetLang: TargetLang,
  declaredSourceLang?: string,
): Promise<{ translatedText: string; detectedSourceLang: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }

  const modelId = process.env.GEMINI_TRANSLATION_MODEL || "gemini-3.5-flash-lite";
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: modelId,
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.1,
    },
  });

  const sourceHint =
    declaredSourceLang && declaredSourceLang !== "auto"
      ? `Declared original language: ${declaredSourceLang}.`
      : "Detect the original language automatically (en, am, om, or ti).";

  const prompt = [
    `You are a strict, neutral translation engine for SafeLink Ethiopia.`,
    `${sourceHint}`,
    `Translate the following original text directly into ${LANG_NAMES[targetLang]} (${targetLang}).`,
    `Rules:`,
    `- Preserve exact meaning, context, tone, and sensitive legal/medical/accountability terminology.`,
    `- Do NOT summarize, rewrite, censor, or add any information.`,
    `- Return ONLY valid JSON with keys: "detectedSourceLang" (one of "en", "am", "om", "ti") and "translatedText" (string).`,
    ``,
    `Original text:`,
    text,
  ].join("\n");

  const result = await model.generateContent(prompt);
  const raw = result.response.text().trim();
  const parsed = JSON.parse(raw) as {
    detectedSourceLang?: string;
    translatedText?: string;
  };

  const translatedText =
    typeof parsed.translatedText === "string" ? parsed.translatedText.trim() : "";
  const detectedSourceLang =
    typeof parsed.detectedSourceLang === "string" &&
    ["en", "am", "om", "ti"].includes(parsed.detectedSourceLang)
      ? parsed.detectedSourceLang
      : declaredSourceLang && declaredSourceLang !== "auto"
        ? declaredSourceLang
        : "und";

  if (!translatedText) {
    throw new Error("EMPTY_TRANSLATION");
  }

  return { translatedText, detectedSourceLang };
}

function createTranslateHandler(isAdmin: boolean) {
  return async (req: Request, res: Response): Promise<void> => {
    const targetLang =
      typeof req.body?.targetLang === "string"
        ? req.body.targetLang.trim().toLowerCase()
        : "";

    if (!(SUPPORTED_TARGET_LANGS as readonly string[]).includes(targetLang)) {
      res.status(400).json({ message: "Unsupported target language." });
      return;
    }

    const resolved = await resolveOriginalText(req, isAdmin);
    if (!resolved.ok) {
      res.status(resolved.status).json({ message: resolved.message });
      return;
    }

    if (!resolved.text) {
      res.status(400).json({ message: "Original text is empty." });
      return;
    }

    if (
      resolved.declaredSourceLang &&
      resolved.declaredSourceLang !== "auto" &&
      resolved.declaredSourceLang === targetLang
    ) {
      res.status(200).json({
        translatedText: resolved.text,
        detectedSourceLang: resolved.declaredSourceLang,
        targetLang,
        cached: true,
      });
      return;
    }

    const cacheKey = makeCacheKey(resolved.text, targetLang);
    const cached = await TranslationCache.findOne({ cacheKey }).lean();
    if (cached) {
      res.status(200).json({
        translatedText: cached.translatedText,
        detectedSourceLang: cached.detectedSourceLang,
        targetLang: cached.targetLang,
        cached: true,
      });
      return;
    }

    try {
      const { translatedText, detectedSourceLang } = await translateWithGemini(
        resolved.text,
        targetLang as TargetLang,
        resolved.declaredSourceLang,
      );

      await TranslationCache.findOneAndUpdate(
        { cacheKey },
        {
          cacheKey,
          targetLang,
          detectedSourceLang,
          translatedText,
        },
        { upsert: true },
      );

      res.status(200).json({
        translatedText,
        detectedSourceLang,
        targetLang,
        cached: false,
      });
    } catch (err) {
      const isMissingKey =
        err instanceof Error && err.message === "GEMINI_API_KEY_MISSING";
      // Never log sensitive report text or PII.
      res.status(503).json({
        message: isMissingKey
          ? "Gemini translation API key is not configured."
          : "Translation service is temporarily unavailable.",
      });
    }
  };
}

publicTranslateRouter.post("/", translateLimiter, createTranslateHandler(false));

adminTranslateRouter.use(requireRole("admin"));
adminTranslateRouter.post("/", createTranslateHandler(true));
