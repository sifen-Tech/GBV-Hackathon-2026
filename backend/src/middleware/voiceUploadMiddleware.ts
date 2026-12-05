import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { MAX_AUDIO_BYTES } from "../services/audioStorageService";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: 1,
  },
});

export function audioUploadMulter(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.single("audio")(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({
          success: false,
          message: "Audio file exceeds the 5 MB size limit.",
        });
        return;
      }

      res.status(400).json({
        success: false,
        message: "Invalid audio upload.",
      });
      return;
    }

    res.status(400).json({
      success: false,
      message: "Failed to process audio upload.",
    });
  });
}

const RATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const MAX_UPLOADS_PER_WINDOW = 15;
const uploadBuckets = new Map<string, number[]>();

export function audioUploadRateLimiter(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const sessionHeader = req.header("x-session-id");
  const authHeader = req.header("authorization");
  const key = authHeader
    ? `auth:${authHeader.slice(-16)}`
    : sessionHeader
      ? `session:${sessionHeader}`
      : `ip:${req.ip || "unknown"}`;

  const now = Date.now();
  const windowStart = now - RATE_WINDOW_MS;
  const timestamps = (uploadBuckets.get(key) ?? []).filter(
    (ts) => ts > windowStart,
  );

  if (timestamps.length >= MAX_UPLOADS_PER_WINDOW) {
    res.status(429).json({
      success: false,
      message: "Too many voice note uploads. Please wait a moment and try again.",
    });
    return;
  }

  timestamps.push(now);
  uploadBuckets.set(key, timestamps);
  next();
}
