import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { CivicReport } from "../../models/CivicReport";
import { AuthenticatedRequest, requireRole, resolveActor } from "./authAdapter";
import { writeAudit } from "./audit";
import {
  CIVIC_REPORT_CATEGORIES,
  CIVIC_REPORT_STATUSES,
} from "./constants";
import { createRateLimiter } from "./rateLimit";
import { cleanRequiredText, escapeText, isOneOf } from "./validation";

export const publicCivicRouter = Router();
export const adminCivicRouter = Router();

const UPLOAD_DIR = path.resolve(process.cwd(), "uploads", "civic");
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME_TO_EXT[file.mimetype] || ".bin";
    const randomName = `${crypto.randomBytes(16).toString("hex")}${ext}`;
    cb(null, randomName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TO_EXT[file.mimetype]) {
      cb(new Error("Unsupported evidence file type. Allowed: JPG, PNG, WebP, PDF."));
      return;
    }
    cb(null, true);
  },
});

const civicSubmitLimiter = createRateLimiter(10, 15 * 60 * 1000);

function generateRefCode(): string {
  return `CIV-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
}

type CivicFileRequest = Request;

/**
 * POST /api/civic/reports
 * Public or authenticated submission of a civic corruption/injustice report.
 */
publicCivicRouter.post(
  "/reports",
  civicSubmitLimiter,
  (req: Request, res: Response, next) => {
    upload.single("evidence")(req, res, (err: unknown) => {
      if (err) {
        const msg = err instanceof Error ? err.message : "File upload error.";
        res.status(400).json({ message: msg });
        return;
      }
      next();
    });
  },
  async (req: CivicFileRequest, res: Response): Promise<void> => {
    const cleanupUploadedFile = () => {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
    };

    const { category, description, incidentDate, region, anonymous, originalLanguage } =
      req.body || {};

    if (!isOneOf(category, CIVIC_REPORT_CATEGORIES)) {
      cleanupUploadedFile();
      res.status(400).json({ message: "Invalid report category." });
      return;
    }

    const descCheck = cleanRequiredText(description, "description", 10, 4000);
    if (!descCheck.ok) {
      cleanupUploadedFile();
      res.status(400).json({ message: descCheck.error });
      return;
    }

    const regionCheck = cleanRequiredText(region, "region", 2, 120);
    if (!regionCheck.ok) {
      cleanupUploadedFile();
      res.status(400).json({ message: regionCheck.error });
      return;
    }

    const parsedDate = new Date(String(incidentDate || ""));
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() > Date.now() + 86400000) {
      cleanupUploadedFile();
      res.status(400).json({ message: "Invalid incident date." });
      return;
    }

    const isAnonymous =
      anonymous === true || anonymous === "true" || anonymous === "1" || anonymous === undefined;

    let reporterId: string | undefined;
    if (!isAnonymous) {
      const actor = await resolveActor(req);
      if (actor) {
        reporterId = actor.id;
      }
    }

    const refCode = generateRefCode();
    const recoveryCode = `REC-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
    const recoveryCodeHash = crypto
      .createHash("sha256")
      .update(recoveryCode)
      .digest("hex");

    const evidence = req.file
      ? {
          filename: req.file.filename,
          originalName: escapeText(path.basename(req.file.originalname)).slice(0, 160),
          mimeType: req.file.mimetype,
          size: req.file.size,
          sha256: crypto
            .createHash("sha256")
            .update(fs.readFileSync(req.file.path))
            .digest("hex"),
        }
      : undefined;

    const safeOriginalLang = isOneOf(originalLanguage, ["en", "am", "om", "ti", "auto"] as const)
      ? originalLanguage
      : "auto";

    const report = await CivicReport.create({
      refCode,
      recoveryCodeHash,
      category,
      description: descCheck.value,
      originalLanguage: safeOriginalLang,
      incidentDate: parsedDate,
      region: regionCheck.value,
      anonymous: isAnonymous,
      reporterId: isAnonymous ? undefined : reporterId,
      status: "received",
      evidence,
    });

    res.status(201).json({
      refCode: report.refCode,
      recoveryCode,
      status: report.status,
      evidenceSha256: evidence?.sha256 || null,
      createdAt: report.createdAt,
    });
  },
);

/**
 * GET /api/civic/stats
 * Public privacy-preserving aggregated statistics (counts by category & status only).
 */
publicCivicRouter.get(
  "/stats",
  async (_req: Request, res: Response): Promise<void> => {
    const [byCategory, byStatus, total] = await Promise.all([
      CivicReport.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }]),
      CivicReport.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      CivicReport.countDocuments(),
    ]);

    res.status(200).json({
      total,
      byCategory: Object.fromEntries(
        (byCategory as Array<{ _id: string; count: number }>).map((r) => [
          r._id,
          r.count,
        ]),
      ),
      byStatus: Object.fromEntries(
        (byStatus as Array<{ _id: string; count: number }>).map((r) => [
          r._id,
          r.count,
        ]),
      ),
    });
  },
);

/**
 * GET /api/civic/reports/:refCode
 * Public status-only lookup. Never returns report description, reporterId, or evidence.
 */
publicCivicRouter.get(
  "/reports/:refCode",
  async (req: Request, res: Response): Promise<void> => {
    const refCode = String(req.params.refCode || "").trim().toUpperCase();
    if (!/^CIV-[A-F0-9]{12}$/.test(refCode)) {
      res.status(400).json({ message: "Invalid reference code format." });
      return;
    }

    const report = await CivicReport.findOne({ refCode }).select(
      "refCode status reviewerNote updatedAt -_id",
    );

    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    res.status(200).json({
      refCode: report.refCode,
      status: report.status,
      reviewerNote: report.reviewerNote || null,
      updatedAt: report.updatedAt,
    });
  },
);

adminCivicRouter.use(requireRole("admin"));

/**
 * GET /api/admin/civic-reports
 */
adminCivicRouter.get("/", async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const statusParam = req.query.status;
  const filter: Record<string, unknown> = {};
  if (statusParam && statusParam !== "all") {
    if (!isOneOf(statusParam, CIVIC_REPORT_STATUSES)) {
      res.status(400).json({ message: "Invalid civic report status filter." });
      return;
    }
    filter.status = statusParam;
  }

  const reports = await CivicReport.find(filter).sort({ createdAt: -1 }).limit(100);
  res.status(200).json({ reports });
});

/**
 * GET /api/admin/civic-reports/:id
 */
adminCivicRouter.get("/:id", async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const id = String(req.params.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ message: "Invalid report ID." });
    return;
  }

  const report = await CivicReport.findById(id);
  if (!report) {
    res.status(404).json({ message: "Report not found." });
    return;
  }

  res.status(200).json({ report });
});

/**
 * GET /api/admin/civic-reports/:id/evidence
 * Serves uploaded evidence only to authorized reviewers.
 */
adminCivicRouter.get(
  "/:id/evidence",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: "Invalid report ID." });
      return;
    }

    const report = await CivicReport.findById(id);
    if (!report || !report.evidence?.filename) {
      res.status(404).json({ message: "Evidence file not found." });
      return;
    }

    const safeName = path.basename(report.evidence.filename);
    const fullPath = path.join(UPLOAD_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ message: "Evidence file missing on disk." });
      return;
    }

    res.setHeader("Content-Type", report.evidence.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.sendFile(fullPath);
  },
);

/**
 * PATCH /api/admin/civic-reports/:id/status
 */
adminCivicRouter.patch(
  "/:id/status",
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const id = String(req.params.id || "");
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: "Invalid report ID." });
      return;
    }

    const { status, note } = req.body || {};
    if (!isOneOf(status, CIVIC_REPORT_STATUSES)) {
      res.status(400).json({ message: "Invalid status value." });
      return;
    }

    const noteCheck = cleanRequiredText(note, "note", 3, 1000);
    if (!noteCheck.ok) {
      res.status(400).json({ message: noteCheck.error });
      return;
    }

    const report = await CivicReport.findByIdAndUpdate(
      id,
      {
        status,
        reviewerNote: noteCheck.value,
        reviewedBy: req.actor!.id,
        reviewedAt: new Date(),
      },
      { new: true },
    );

    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    await writeAudit({
      actorId: req.actor!.id,
      action: "civic.status_change",
      targetType: "CivicReport",
      targetId: String(report._id),
    });

    res.status(200).json({ report });
  },
);
