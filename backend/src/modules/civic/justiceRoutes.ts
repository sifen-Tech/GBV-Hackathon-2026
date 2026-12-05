import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { JusticeEntry } from "../../models/JusticeEntry";
import { AuthenticatedRequest, requireRole } from "./authAdapter";
import { writeAudit } from "./audit";
import { hasValidImageSignature } from "./fileMagic";
import { cleanHttpUrl, cleanRequiredText, escapeText } from "./validation";

export const publicJusticeRouter = Router();
export const adminJusticeRouter = Router();

const JUSTICE_UPLOAD_DIR = path.resolve(process.cwd(), "uploads", "justice");
const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_PHOTO_MIME: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

fs.mkdirSync(JUSTICE_UPLOAD_DIR, { recursive: true });

const photoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, JUSTICE_UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_PHOTO_MIME[file.mimetype] || ".bin";
    cb(null, `${crypto.randomBytes(16).toString("hex")}${ext}`);
  },
});

const uploadPhoto = multer({
  storage: photoStorage,
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_PHOTO_MIME[file.mimetype]) {
      cb(new Error("Only JPG, PNG, or WebP photos are allowed (max 2 MB)."));
      return;
    }
    cb(null, true);
  },
});

type JusticeFileRequest = AuthenticatedRequest;

function handlePhotoUpload(req: Request, res: Response, next: () => void) {
  uploadPhoto.single("photo")(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : "Photo upload failed.";
      res.status(400).json({ message: msg });
      return;
    }
    next();
  });
}

function removeFileIfExists(filename?: string) {
  if (!filename) return;
  const full = path.join(JUSTICE_UPLOAD_DIR, path.basename(filename));
  if (fs.existsSync(full)) {
    fs.unlinkSync(full);
  }
}

/**
 * GET /api/justice/entries
 * Public endpoint: returns ONLY entries that are verified, published, and have an officialSourceUrl.
 */
publicJusticeRouter.get("/entries", async (req: Request, res: Response): Promise<void> => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const category =
    typeof req.query.category === "string" ? req.query.category.trim() : "";

  const filter: Record<string, unknown> = {
    verified: true,
    published: true,
    officialSourceUrl: { $exists: true, $ne: "" },
  };

  if (category && category !== "all") {
    filter.category = category;
  }

  if (q) {
    const safeRegex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [
      { title: safeRegex },
      { summary: safeRegex },
      { decision: safeRegex },
      { sanction: safeRegex },
    ];
  }

  const docs = await JusticeEntry.find(filter)
    .sort({ decisionDate: -1 })
    .limit(100)
    .lean();

  const entries = docs.map((doc) => ({
    ...doc,
    hasPublicPhoto: Boolean(
      doc.verified &&
        doc.published &&
        doc.photoPermissionConfirmed &&
        doc.photo?.filename,
    ),
    photo: doc.photoPermissionConfirmed ? doc.photo : undefined,
  }));

  res.status(200).json({ entries });
});

/**
 * GET /api/justice/entries/:id/photo
 * Public photo route: serves photo ONLY if verified, published, and permission-confirmed.
 */
publicJusticeRouter.get(
  "/entries/:id/photo",
  async (req: Request, res: Response): Promise<void> => {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: "Invalid entry ID." });
      return;
    }

    const entry = await JusticeEntry.findById(id);
    if (
      !entry ||
      !entry.verified ||
      !entry.published ||
      !entry.photoPermissionConfirmed ||
      !entry.photo?.filename
    ) {
      res.status(404).json({ message: "Photo not available." });
      return;
    }

    const fullPath = path.join(
      JUSTICE_UPLOAD_DIR,
      path.basename(entry.photo.filename),
    );
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ message: "Photo file not found." });
      return;
    }

    res.setHeader("Content-Type", entry.photo.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(fullPath);
  },
);

adminJusticeRouter.use(requireRole("admin"));

/**
 * GET /api/admin/justice
 */
adminJusticeRouter.get("/", async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  const entries = await JusticeEntry.find().sort({ createdAt: -1 }).limit(100);
  res.status(200).json({ entries });
});

/**
 * GET /api/admin/justice/:id/photo
 * Admin-only photo preview route.
 */
adminJusticeRouter.get(
  "/:id/photo",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: "Invalid entry ID." });
      return;
    }

    const entry = await JusticeEntry.findById(id);
    if (!entry || !entry.photo?.filename) {
      res.status(404).json({ message: "Photo not found." });
      return;
    }

    const fullPath = path.join(
      JUSTICE_UPLOAD_DIR,
      path.basename(entry.photo.filename),
    );
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ message: "Photo file missing." });
      return;
    }

    res.setHeader("Content-Type", entry.photo.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(fullPath);
  },
);

/**
 * POST /api/admin/justice
 */
adminJusticeRouter.post(
  "/",
  handlePhotoUpload,
  async (req: JusticeFileRequest, res: Response): Promise<void> => {
    const cleanup = () => {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    };

    const titleCheck = cleanRequiredText(req.body?.title, "title", 3, 220);
    const summaryCheck = cleanRequiredText(req.body?.summary, "summary", 10, 2000);
    const decisionCheck = cleanRequiredText(req.body?.decision, "decision", 5, 1500);
    const sanctionCheck = cleanRequiredText(req.body?.sanction, "sanction", 3, 500);
    const urlCheck = cleanHttpUrl(req.body?.officialSourceUrl, "officialSourceUrl");

    for (const check of [
      titleCheck,
      summaryCheck,
      decisionCheck,
      sanctionCheck,
      urlCheck,
    ]) {
      if (!check.ok) {
        cleanup();
        res.status(400).json({ message: check.error });
        return;
      }
    }

    const decisionDate = new Date(String(req.body?.decisionDate || ""));
    if (Number.isNaN(decisionDate.getTime())) {
      cleanup();
      res.status(400).json({ message: "Invalid decisionDate." });
      return;
    }

    const photoPermissionConfirmed =
      req.body?.photoPermissionConfirmed === true ||
      req.body?.photoPermissionConfirmed === "true";

    let photo:
      | { filename: string; originalName: string; mimeType: string; size: number }
      | undefined;

    if (req.file) {
      if (!photoPermissionConfirmed) {
        cleanup();
        res.status(400).json({
          message:
            "You must confirm you have permission or an official source for this photo.",
        });
        return;
      }

      if (!hasValidImageSignature(req.file.path, req.file.mimetype)) {
        cleanup();
        res.status(400).json({
          message: "Photo file content does not match a valid JPG, PNG, or WebP image.",
        });
        return;
      }

      photo = {
        filename: req.file.filename,
        originalName: escapeText(path.basename(req.file.originalname)).slice(0, 160),
        mimeType: req.file.mimetype,
        size: req.file.size,
      };
    }

    const photoAlt =
      typeof req.body?.photoAlt === "string" && req.body.photoAlt.trim()
        ? escapeText(req.body.photoAlt.trim()).slice(0, 250)
        : undefined;

    const category =
      typeof req.body?.category === "string" && req.body.category.trim()
        ? req.body.category.trim().slice(0, 80)
        : "procurement";

    const isDemo =
      req.body?.isDemo !== false && req.body?.isDemo !== "false";
    const originalLanguage =
      typeof req.body?.originalLanguage === "string" &&
      ["en", "am", "om", "ti", "auto"].includes(req.body.originalLanguage)
        ? req.body.originalLanguage
        : "en";

    const entry = await JusticeEntry.create({
      title: (titleCheck as { ok: true; value: string }).value,
      summary: (summaryCheck as { ok: true; value: string }).value,
      decision: (decisionCheck as { ok: true; value: string }).value,
      sanction: (sanctionCheck as { ok: true; value: string }).value,
      originalLanguage,
      category,
      decisionDate,
      officialSourceUrl: (urlCheck as { ok: true; value: string }).value,
      photo,
      photoAlt,
      photoPermissionConfirmed,
      verified: false,
      published: false,
      isDemo,
    });

    res.status(201).json({ entry });
  },
);

/**
 * PATCH /api/admin/justice/:id/photo
 * Replace or remove an entry's photo.
 */
adminJusticeRouter.patch(
  "/:id/photo",
  handlePhotoUpload,
  async (req: JusticeFileRequest, res: Response): Promise<void> => {
    const cleanup = () => {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    };

    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      cleanup();
      res.status(400).json({ message: "Invalid entry ID." });
      return;
    }

    const entry = await JusticeEntry.findById(id);
    if (!entry) {
      cleanup();
      res.status(404).json({ message: "Justice entry not found." });
      return;
    }

    if (req.body?.remove === "true" || req.body?.remove === true) {
      removeFileIfExists(entry.photo?.filename);
      entry.photo = undefined;
      entry.photoAlt = undefined;
      entry.photoPermissionConfirmed = false;
      await entry.save();
      res.status(200).json({ entry });
      return;
    }

    if (!req.file) {
      res.status(400).json({ message: "Please choose a photo file to upload." });
      return;
    }

    const photoPermissionConfirmed =
      req.body?.photoPermissionConfirmed === true ||
      req.body?.photoPermissionConfirmed === "true";

    if (!photoPermissionConfirmed) {
      cleanup();
      res.status(400).json({
        message:
          "You must confirm you have permission or an official source for this photo.",
      });
      return;
    }

    if (!hasValidImageSignature(req.file.path, req.file.mimetype)) {
      cleanup();
      res.status(400).json({
        message: "Photo file content does not match a valid JPG, PNG, or WebP image.",
      });
      return;
    }

    removeFileIfExists(entry.photo?.filename);
    entry.photo = {
      filename: req.file.filename,
      originalName: escapeText(path.basename(req.file.originalname)).slice(0, 160),
      mimeType: req.file.mimetype,
      size: req.file.size,
    };
    entry.photoPermissionConfirmed = true;
    if (typeof req.body?.photoAlt === "string") {
      entry.photoAlt = escapeText(req.body.photoAlt.trim()).slice(0, 250);
    }
    await entry.save();

    res.status(200).json({ entry });
  },
);

/**
 * PATCH /api/admin/justice/:id/verify
 */
adminJusticeRouter.patch(
  "/:id/verify",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: "Invalid entry ID." });
      return;
    }

    const entry = await JusticeEntry.findByIdAndUpdate(
      id,
      {
        verified: true,
        verifiedBy: req.actor!.id,
        verifiedAt: new Date(),
      },
      { new: true },
    );

    if (!entry) {
      res.status(404).json({ message: "Justice entry not found." });
      return;
    }

    res.status(200).json({ entry });
  },
);

/**
 * PATCH /api/admin/justice/:id/publish
 */
adminJusticeRouter.patch(
  "/:id/publish",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: "Invalid entry ID." });
      return;
    }

    const existing = await JusticeEntry.findById(id);
    if (!existing) {
      res.status(404).json({ message: "Justice entry not found." });
      return;
    }

    if (!existing.verified || !existing.officialSourceUrl) {
      res.status(400).json({
        message: "Entry must be verified and have an officialSourceUrl before publishing.",
      });
      return;
    }

    existing.published = true;
    existing.publishedBy = req.actor!.id;
    existing.publishedAt = new Date();
    await existing.save();

    await writeAudit({
      actorId: req.actor!.id,
      action: "justice.publish",
      targetType: "JusticeEntry",
      targetId: String(existing._id),
    });

    res.status(200).json({ entry: existing });
  },
);

/**
 * PATCH /api/admin/justice/:id/unpublish
 */
adminJusticeRouter.patch(
  "/:id/unpublish",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: "Invalid entry ID." });
      return;
    }

    const entry = await JusticeEntry.findByIdAndUpdate(
      id,
      { published: false },
      { new: true },
    );

    if (!entry) {
      res.status(404).json({ message: "Justice entry not found." });
      return;
    }

    await writeAudit({
      actorId: req.actor!.id,
      action: "justice.unpublish",
      targetType: "JusticeEntry",
      targetId: String(entry._id),
    });

    res.status(200).json({ entry });
  },
);
