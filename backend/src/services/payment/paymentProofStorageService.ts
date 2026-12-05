import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import path from "path";
import { Readable } from "stream";
import { decryptBuffer, encryptBuffer } from "../crypto/encryptionService";
import {
  isSupportedSanitizedImageMime,
  stripImageMetadata,
} from "../imageSanitizer";

export const MAX_PAYMENT_PROOF_BYTES = 10 * 1024 * 1024; // 10 MB
export const PAYMENT_PROOF_URL_TTL_SECONDS = 300; // 5 minutes
const PAYMENT_PROOF_BUCKET = "payment_proofs";

const ALLOWED_PROOF_TYPES: Record<string, readonly string[]> = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
};

function getProofBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database connection is not ready.");
  }
  return new mongoose.mongo.GridFSBucket(db, {
    bucketName: PAYMENT_PROOF_BUCKET,
  });
}

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "application/pdf") {
    return (
      buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-"
    );
  }
  if (mimeType === "image/jpeg") {
    return (
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff
    );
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
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export function validateAndPreparePaymentProof(params: {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}):
  | {
      ok: true;
      buffer: Buffer;
      mimeType: string;
      displayName: string;
      sizeBytes: number;
    }
  | { ok: false; message: string } {
  const baseMime = (params.mimetype || "").split(";")[0].trim().toLowerCase();
  const allowedExts = ALLOWED_PROOF_TYPES[baseMime];
  if (!allowedExts) {
    return {
      ok: false,
      message: "Payment proof must be a PDF, JPG, PNG, or WEBP file.",
    };
  }

  const ext = path.extname(params.originalname || "").toLowerCase();
  if (!ext || !allowedExts.includes(ext)) {
    return {
      ok: false,
      message: "File extension does not match the uploaded file type.",
    };
  }

  if (!params.buffer || params.buffer.length <= 0) {
    return { ok: false, message: "Uploaded payment proof is empty." };
  }

  if (params.buffer.length > MAX_PAYMENT_PROOF_BYTES) {
    return {
      ok: false,
      message: "Payment proof file exceeds the 10 MB limit.",
    };
  }

  if (!validateMagicBytes(params.buffer, baseMime)) {
    return {
      ok: false,
      message: "File content does not match the declared file type.",
    };
  }

  let processedBuffer = params.buffer;
  if (isSupportedSanitizedImageMime(baseMime)) {
    try {
      processedBuffer = stripImageMetadata(params.buffer, baseMime).buffer;
    } catch {
      return {
        ok: false,
        message: "Image proof could not be verified safely.",
      };
    }
  }

  const cleanName =
    path
      .basename(params.originalname || "")
      .replace(/[^\w.\- ()]/g, "_")
      .trim()
      .slice(0, 120) || `proof${ext}`;

  return {
    ok: true,
    buffer: processedBuffer,
    mimeType: baseMime,
    displayName: cleanName,
    sizeBytes: processedBuffer.length,
  };
}

export async function uploadEncryptedPaymentProof(
  buffer: Buffer,
  metadata: {
    payment_id: string;
    mime_type: string;
    size_bytes: number;
  },
): Promise<string> {
  const bucket = getProofBucket();
  const encrypted = encryptBuffer(buffer, metadata.payment_id);

  return new Promise<string>((resolve, reject) => {
    const stream = bucket.openUploadStream("payment-proof", {
      metadata: {
        payment_id: metadata.payment_id,
        mime_type: metadata.mime_type,
        size_bytes: metadata.size_bytes,
        encrypted: true,
        uploaded_at: new Date(),
      },
    });
    stream.on("error", (err) => reject(err));
    stream.on("finish", () => resolve(stream.id.toString()));
    Readable.from(encrypted).pipe(stream);
  });
}

export async function downloadDecryptedPaymentProof(
  storageKey: string,
  paymentId: string,
): Promise<Buffer> {
  if (!storageKey || !mongoose.Types.ObjectId.isValid(storageKey)) {
    throw new Error("Invalid payment proof storage key.");
  }
  const bucket = getProofBucket();
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    const stream = bucket.openDownloadStream(
      new mongoose.Types.ObjectId(storageKey),
    );
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("error", (err) => reject(err));
    stream.on("end", () => resolve());
  });
  const encrypted = Buffer.concat(chunks);
  return decryptBuffer(encrypted, { aad: paymentId });
}

export async function deletePaymentProof(storageKey: string): Promise<void> {
  if (!storageKey || !mongoose.Types.ObjectId.isValid(storageKey)) return;
  const bucket = getProofBucket();
  try {
    await bucket.delete(new mongoose.Types.ObjectId(storageKey));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("FileNotFound")) return;
    throw err;
  }
}

export interface PaymentProofStreamPayload {
  purpose: "payment_proof_stream";
  payment_id: string;
  admin_id: string;
}

export function signPaymentProofToken(params: {
  payment_id: string;
  admin_id: string;
}): { token: string; expires_at: string; expires_in_seconds: number } {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT secret is not configured.");
  }

  const token = jwt.sign(
    {
      purpose: "payment_proof_stream",
      payment_id: params.payment_id,
      admin_id: params.admin_id,
    },
    secret,
    { expiresIn: PAYMENT_PROOF_URL_TTL_SECONDS },
  );

  return {
    token,
    expires_at: new Date(
      Date.now() + PAYMENT_PROOF_URL_TTL_SECONDS * 1000,
    ).toISOString(),
    expires_in_seconds: PAYMENT_PROOF_URL_TTL_SECONDS,
  };
}

export function verifyPaymentProofToken(
  token: string,
):
  | { valid: true; payload: PaymentProofStreamPayload }
  | { valid: false; expired: boolean } {
  const secret = process.env.JWT_SECRET;
  if (!secret || !token) return { valid: false, expired: false };
  try {
    const decoded = jwt.verify(token, secret) as PaymentProofStreamPayload;
    if (decoded.purpose !== "payment_proof_stream") {
      return { valid: false, expired: false };
    }
    return { valid: true, payload: decoded };
  } catch (err) {
    const expired = err instanceof Error && err.name === "TokenExpiredError";
    return { valid: false, expired };
  }
}
