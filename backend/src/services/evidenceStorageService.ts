import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import path from "path";
import { Readable } from "stream";
import type { EvidenceCategory } from "../models/Report";
import {
  isSupportedSanitizedImageMime,
  stripImageMetadata,
} from "./imageSanitizer";

export const MAX_EVIDENCE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_EVIDENCE_TOTAL_BYTES = 25 * 1024 * 1024; // 25 MB per report
export const MAX_EVIDENCE_FILES_PER_REPORT = 10;
export const EVIDENCE_URL_TTL_SECONDS = 300; // ~5 minutes

const EVIDENCE_BUCKET_NAME = "report_evidence";

interface AllowedEvidenceSpec {
  category: EvidenceCategory;
  extensions: readonly string[];
}

export const ALLOWED_EVIDENCE_TYPES: Record<string, AllowedEvidenceSpec> = {
  // Images (EXIF/GPS stripped server-side)
  "image/jpeg": { category: "image", extensions: [".jpg", ".jpeg"] },
  "image/png": { category: "image", extensions: [".png"] },
  "image/webp": { category: "image", extensions: [".webp"] },
  "image/gif": { category: "image", extensions: [".gif"] },

  // Audio
  "audio/webm": { category: "audio", extensions: [".webm"] },
  "audio/ogg": { category: "audio", extensions: [".ogg"] },
  "audio/mp4": { category: "audio", extensions: [".m4a", ".mp4"] },
  "audio/mpeg": { category: "audio", extensions: [".mp3"] },
  "audio/wav": { category: "audio", extensions: [".wav"] },

  // Video
  "video/mp4": { category: "video", extensions: [".mp4"] },
  "video/webm": { category: "video", extensions: [".webm"] },
  "video/quicktime": { category: "video", extensions: [".mov"] },

  // Common documents
  "application/pdf": { category: "document", extensions: [".pdf"] },
  "text/plain": { category: "document", extensions: [".txt"] },
  "application/msword": { category: "document", extensions: [".doc"] },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
    category: "document",
    extensions: [".docx"],
  },
};

function getEvidenceBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database connection is not ready.");
  }
  return new mongoose.mongo.GridFSBucket(db, {
    bucketName: EVIDENCE_BUCKET_NAME,
  });
}

export function sanitizeDisplayFilename(rawName: string, fallbackExt: string): string {
  const base = path.basename(rawName || "").replace(/[^\w.\- ()]/g, "_").trim();
  if (!base) {
    return `evidence${fallbackExt}`;
  }
  return base.slice(0, 120);
}

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "application/pdf") {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/gif") {
    const sig = buffer.subarray(0, 6).toString("ascii");
    return sig === "GIF87a" || sig === "GIF89a";
  }
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    // ZIP container signature PK
    return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  }
  return true;
}

export function validateAndPrepareEvidenceBuffer(params: {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}):
  | {
      ok: true;
      buffer: Buffer;
      mimeType: string;
      category: EvidenceCategory;
      exifStripped: boolean;
      displayName: string;
      sizeBytes: number;
    }
  | { ok: false; message: string } {
  const baseMime = (params.mimetype || "").split(";")[0].trim().toLowerCase();
  const spec = ALLOWED_EVIDENCE_TYPES[baseMime];
  if (!spec) {
    return { ok: false, message: "Unsupported evidence file type." };
  }

  const ext = path.extname(params.originalname || "").toLowerCase();
  if (!ext || !spec.extensions.includes(ext)) {
    return {
      ok: false,
      message: "File extension does not match an allowed evidence file type.",
    };
  }

  if (!params.buffer || params.buffer.length <= 0) {
    return { ok: false, message: "Uploaded file is empty." };
  }

  if (params.buffer.length > MAX_EVIDENCE_FILE_BYTES) {
    return { ok: false, message: "Evidence file exceeds the 10 MB size limit." };
  }

  if (!validateMagicBytes(params.buffer, baseMime)) {
    return {
      ok: false,
      message: "File content does not match the declared file type.",
    };
  }

  let processedBuffer = params.buffer;
  let exifStripped = false;

  if (isSupportedSanitizedImageMime(baseMime)) {
    try {
      const stripped = stripImageMetadata(params.buffer, baseMime);
      processedBuffer = stripped.buffer;
      exifStripped = stripped.exifStripped;
    } catch {
      return {
        ok: false,
        message: "Image could not be verified and sanitized safely.",
      };
    }
  }

  return {
    ok: true,
    buffer: processedBuffer,
    mimeType: baseMime,
    category: spec.category,
    exifStripped,
    displayName: sanitizeDisplayFilename(params.originalname, ext),
    sizeBytes: processedBuffer.length,
  };
}

/**
 * Stores evidence in private GridFS under an opaque generated ObjectId.
 * Never uses the original filename as a storage path or key.
 */
export async function uploadEvidenceBuffer(
  buffer: Buffer,
  metadata: {
    mime_type: string;
    category: EvidenceCategory;
    size_bytes: number;
    exif_stripped: boolean;
  },
): Promise<string> {
  const bucket = getEvidenceBucket();
  return new Promise<string>((resolve, reject) => {
    const stream = bucket.openUploadStream("evidence-object", {
      metadata: {
        mime_type: metadata.mime_type,
        category: metadata.category,
        size_bytes: metadata.size_bytes,
        exif_stripped: metadata.exif_stripped,
        uploaded_at: new Date(),
      },
    });
    stream.on("error", (err) => reject(err));
    stream.on("finish", () => resolve(stream.id.toString()));
    Readable.from(buffer).pipe(stream);
  });
}

export async function deleteEvidenceFile(storageKey: string): Promise<void> {
  if (!storageKey || !mongoose.Types.ObjectId.isValid(storageKey)) return;
  const bucket = getEvidenceBucket();
  try {
    await bucket.delete(new mongoose.Types.ObjectId(storageKey));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("FileNotFound")) return;
    throw err;
  }
}

export async function getEvidenceFileMetadata(storageKey: string): Promise<{
  length: number;
  mime_type?: string;
} | null> {
  if (!storageKey || !mongoose.Types.ObjectId.isValid(storageKey)) return null;
  const bucket = getEvidenceBucket();
  const files = await bucket
    .find({ _id: new mongoose.Types.ObjectId(storageKey) })
    .limit(1)
    .toArray();
  if (!files || files.length === 0) return null;
  const file = files[0] as { length: number; metadata?: { mime_type?: string } };
  return {
    length: file.length,
    mime_type: file.metadata?.mime_type,
  };
}

export function openEvidenceDownloadStream(storageKey: string) {
  const bucket = getEvidenceBucket();
  return bucket.openDownloadStream(new mongoose.Types.ObjectId(storageKey));
}

export interface EvidenceStreamTokenPayload {
  purpose: "report_evidence_stream";
  scope: "report" | "draft";
  owner_record_id: string;
  attachment_id: string;
  actor_role: "survivor" | "reviewer";
  actor_id: string;
}

export function signEvidenceStreamToken(
  payload: Omit<EvidenceStreamTokenPayload, "purpose">,
): { token: string; expires_at: string; expires_in_seconds: number } {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT secret is not configured.");
  }

  const token = jwt.sign(
    {
      purpose: "report_evidence_stream",
      ...payload,
    },
    secret,
    { expiresIn: EVIDENCE_URL_TTL_SECONDS },
  );

  return {
    token,
    expires_at: new Date(Date.now() + EVIDENCE_URL_TTL_SECONDS * 1000).toISOString(),
    expires_in_seconds: EVIDENCE_URL_TTL_SECONDS,
  };
}

export function verifyEvidenceStreamToken(
  token: string,
):
  | { valid: true; payload: EvidenceStreamTokenPayload }
  | { valid: false; expired: boolean } {
  const secret = process.env.JWT_SECRET;
  if (!secret || !token) return { valid: false, expired: false };

  try {
    const decoded = jwt.verify(token, secret) as EvidenceStreamTokenPayload;
    if (decoded.purpose !== "report_evidence_stream") {
      return { valid: false, expired: false };
    }
    return { valid: true, payload: decoded };
  } catch (err) {
    const expired = err instanceof Error && err.name === "TokenExpiredError";
    return { valid: false, expired };
  }
}

export function sanitizeAttachmentForClient(raw: any) {
  if (!raw) return raw;
  const obj = typeof raw.toObject === "function" ? raw.toObject() : { ...raw };
  delete obj.storage_key;
  return obj;
}
