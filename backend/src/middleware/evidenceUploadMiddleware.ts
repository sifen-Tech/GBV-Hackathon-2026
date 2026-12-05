import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import {
  MAX_EVIDENCE_FILE_BYTES,
  MAX_EVIDENCE_FILES_PER_REPORT,
} from "../services/evidenceStorageService";
import { createAuthRateLimiter } from "./rateLimitMiddleware";
import type { AuthenticatedRequest } from "./authMiddleware";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_EVIDENCE_FILE_BYTES,
    files: MAX_EVIDENCE_FILES_PER_REPORT,
  },
});

export function evidenceSingleMulter(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.single("file")(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(400).json({
        success: false,
        message: "Evidence file exceeds the 10 MB size limit.",
      });
      return;
    }
    res.status(400).json({
      success: false,
      message: "Invalid evidence file upload.",
    });
  });
}

export function evidenceArrayMulter(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.array("attachments", MAX_EVIDENCE_FILES_PER_REPORT)(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({
          success: false,
          message: "One of the evidence files exceeds the 10 MB size limit.",
        });
        return;
      }
      if (err.code === "LIMIT_FILE_COUNT") {
        res.status(400).json({
          success: false,
          message: "You can attach up to 10 files per report.",
        });
        return;
      }
    }
    res.status(400).json({
      success: false,
      message: "Invalid evidence attachment upload.",
    });
  });
}

export const evidenceUploadRateLimiter = createAuthRateLimiter({
  namespace: "report-evidence-upload",
  windowMs: 5 * 60 * 1000,
  maxAttempts: 20,
  lockoutMs: 5 * 60 * 1000,
  getIdentifier: (req) => (req as AuthenticatedRequest).auth?.id ?? null,
  message: "Too many file uploads. Please wait a moment and try again.",
});

export const reportSubmissionRateLimiter = createAuthRateLimiter({
  namespace: "report-submit",
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  lockoutMs: 15 * 60 * 1000,
  getIdentifier: (req) => (req as AuthenticatedRequest).auth?.id ?? null,
  message: "Too many report submissions. Please wait a few minutes and try again.",
});
