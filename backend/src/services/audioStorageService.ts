import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { Readable } from "stream";
import { decryptBuffer, encryptBuffer } from "./crypto/encryptionService";
import {
  decryptConversationMessageText,
  decryptRagHandoff,
  decryptRecommendation,
  decryptSharedAdvisorContexts,
} from "./crypto/recordCryptoService";

export const ALLOWED_AUDIO_MIME_TYPES = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
] as const;

export const MAX_AUDIO_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_AUDIO_DURATION_MS = 120_000; // 120 s
export const AUDIO_URL_TTL_SECONDS = 300; // ~5 minutes

const VOICE_BUCKET_NAME = "voice_notes";

function getBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database connection is not ready.");
  }
  return new mongoose.mongo.GridFSBucket(db, {
    bucketName: VOICE_BUCKET_NAME,
  });
}

/**
 * Normalizes a MIME type (e.g. "audio/webm;codecs=opus" -> "audio/webm")
 * and verifies it is in the allowed audio MIME type allowlist.
 */
export function normalizeAudioMimeType(raw?: unknown): string | null {
  if (typeof raw !== "string") return null;
  const base = raw.split(";")[0].trim().toLowerCase();
  return (ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(base)
    ? base
    : null;
}

/**
 * Stores a validated audio buffer in private MongoDB GridFS storage.
 * Returns the opaque GridFS ObjectId string (`storage_key`), which must never
 * be exposed to clients or written to logs.
 */
export async function uploadAudioBuffer(
  buffer: Buffer,
  metadata: {
    mime_type: string;
    duration_ms: number;
    size_bytes: number;
    conversation_id: string;
    sender_role: string;
  },
): Promise<string> {
  const bucket = getBucket();
  const encryptedBuffer = encryptBuffer(buffer, metadata.conversation_id);

  return new Promise<string>((resolve, reject) => {
    const uploadStream = bucket.openUploadStream("voice-note", {
      metadata: {
        mime_type: metadata.mime_type,
        duration_ms: metadata.duration_ms,
        size_bytes: metadata.size_bytes,
        encrypted: true,
        conversation_id: metadata.conversation_id,
        sender_role: metadata.sender_role,
        uploaded_at: new Date(),
      },
    });

    uploadStream.on("error", (err) => reject(err));
    uploadStream.on("finish", () => resolve(uploadStream.id.toString()));

    Readable.from(encryptedBuffer).pipe(uploadStream);
  });
}

const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function isFileNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const msg = String((err as { message?: string }).message ?? "");
  const code = String((err as { code?: string }).code ?? "");
  return msg.includes("FileNotFound") || code === "ENOENT";
}

/**
 * Deletes a single GridFS audio object with retries.
 * Never logs the storage key itself.
 */
export async function deleteAudioFile(
  storageKey: string,
  maxAttempts = 3,
): Promise<void> {
  if (!storageKey || !mongoose.Types.ObjectId.isValid(storageKey)) {
    return;
  }

  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(storageKey);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await bucket.delete(objectId);
      return;
    } catch (err) {
      if (isFileNotFoundError(err)) {
        return;
      }
      lastError = err;
      console.error(
        `[AudioStorage] Delete attempt ${attempt}/${maxAttempts} failed.`,
      );
      if (attempt < maxAttempts) {
        await sleep(150 * attempt);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to delete audio file from storage.");
}

/**
 * Deletes all GridFS audio files referenced by a list of messages.
 * Throws if any storage deletion fails after retries so the caller never
 * reports success while an audio file still exists.
 */
export async function deleteAudioFilesForMessages(
  messages: Array<{
    type?: string;
    audio?: { storage_key?: string } | null;
  }>,
): Promise<void> {
  const keys = Array.from(
    new Set(
      messages
        .filter((msg) => msg?.type === "audio" && msg.audio?.storage_key)
        .map((msg) => msg.audio!.storage_key as string),
    ),
  );

  for (const key of keys) {
    await deleteAudioFile(key);
  }
}

export async function getAudioFileMetadata(storageKey: string): Promise<{
  length: number;
  mime_type?: string;
} | null> {
  if (!storageKey || !mongoose.Types.ObjectId.isValid(storageKey)) {
    return null;
  }

  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(storageKey);
  const files = await bucket.find({ _id: objectId }).limit(1).toArray();
  if (!files || files.length === 0) return null;

  const file = files[0] as { length: number; metadata?: { mime_type?: string } };
  return {
    length: file.length,
    mime_type: file.metadata?.mime_type,
  };
}

export function openAudioDownloadStream(
  storageKey: string,
  range?: { start: number; end: number },
) {
  const bucket = getBucket();
  const objectId = new mongoose.Types.ObjectId(storageKey);
  if (range) {
    return bucket.openDownloadStream(objectId, {
      start: range.start,
      end: range.end + 1, // GridFS end is exclusive
    });
  }
  return bucket.openDownloadStream(objectId);
}

export async function readDecryptedAudioBuffer(
  storageKey: string,
  conversationId: string,
): Promise<{ buffer: Buffer; mime_type?: string } | null> {
  if (!storageKey || !mongoose.Types.ObjectId.isValid(storageKey)) {
    return null;
  }

  const meta = await getAudioFileMetadata(storageKey);
  if (!meta) return null;

  const stream = openAudioDownloadStream(storageKey);
  const chunks: Buffer[] = [];
  const rawBuffer = await new Promise<Buffer>((resolve, reject) => {
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("error", (err) => reject(err));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
  });

  const buffer = decryptBuffer(rawBuffer, { aad: conversationId });
  return { buffer, mime_type: meta.mime_type };
}

/**
 * Strips private storage fields (`storage_key`) and cleared audio data
 * and decrypts protected message text before any message is returned over REST or Socket.IO.
 */
export function sanitizeMessageForClient(
  rawMessage: any,
  conversationId = "",
) {
  if (!rawMessage) return rawMessage;
  const msg =
    typeof rawMessage.toObject === "function"
      ? rawMessage.toObject()
      : { ...rawMessage };

  if (typeof msg.text === "string" && msg.text) {
    msg.text = decryptConversationMessageText(msg.text, conversationId);
  }
  if (msg.replyTo && typeof msg.replyTo === "object" && typeof msg.replyTo.text === "string") {
    msg.replyTo = {
      ...msg.replyTo,
      text: msg.replyTo.text
        ? decryptConversationMessageText(msg.replyTo.text, conversationId)
        : "",
    };
  }

  if (msg.deleted || msg.deletedForEveryone) {
    delete msg.audio;
  } else if (msg.audio && typeof msg.audio === "object") {
    msg.audio = {
      duration_ms: msg.audio.duration_ms,
      mime_type: msg.audio.mime_type,
      size_bytes: msg.audio.size_bytes,
    };
  }

  return msg;
}

export function sanitizeConversationForClient(
  rawConversation: any,
  viewer?: "user" | "advisor" | "admin",
) {
  if (!rawConversation) return rawConversation;
  const convo =
    typeof rawConversation.toObject === "function"
      ? rawConversation.toObject()
      : { ...rawConversation };
  const convoId = String(convo.conversation_id || "");

  if (convo.rag_handoff) {
    convo.rag_handoff = decryptRagHandoff(convo.rag_handoff, convoId);
  }
  if (Array.isArray(convo.shared_advisor_contexts)) {
    convo.shared_advisor_contexts = decryptSharedAdvisorContexts(
      convo.shared_advisor_contexts,
      convoId,
    );
  }
  if (convo.recommendation) {
    convo.recommendation = decryptRecommendation(convo.recommendation, convoId);
  }

  const messages = Array.isArray(convo.messages) ? convo.messages : [];
  convo.messages = messages
    .filter((msg: any) => {
      if (viewer === "user" && msg.deleted_for_user) return false;
      if (viewer === "advisor" && (msg.deleted_for_advisor || msg.deletedForAdvisor)) {
        return false;
      }
      if (viewer === "admin" && msg.deletedForAdmin) return false;
      return true;
    })
    .map((m: any) => sanitizeMessageForClient(m, convoId));

  return convo;
}

export interface AudioStreamTokenPayload {
  purpose: "voice_audio_stream";
  kind: "conversation" | "admin_advisor" | "report" | "report_draft";
  conversation_id: string;
  message_id: string;
  actor_role: "user" | "advisor" | "admin" | "reviewer";
  actor_id: string;
}

export function signAudioStreamToken(
  payload: Omit<AudioStreamTokenPayload, "purpose">,
): { token: string; expires_at: string; expires_in_seconds: number } {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT secret is not configured.");
  }

  const token = jwt.sign(
    {
      purpose: "voice_audio_stream",
      ...payload,
    },
    secret,
    { expiresIn: AUDIO_URL_TTL_SECONDS },
  );

  const expires_at = new Date(
    Date.now() + AUDIO_URL_TTL_SECONDS * 1000,
  ).toISOString();

  return {
    token,
    expires_at,
    expires_in_seconds: AUDIO_URL_TTL_SECONDS,
  };
}

export function verifyAudioStreamToken(
  token: string,
):
  | { valid: true; payload: AudioStreamTokenPayload }
  | { valid: false; expired: boolean } {
  const secret = process.env.JWT_SECRET;
  if (!secret || !token) {
    return { valid: false, expired: false };
  }

  try {
    const decoded = jwt.verify(token, secret) as AudioStreamTokenPayload;
    if (decoded.purpose !== "voice_audio_stream") {
      return { valid: false, expired: false };
    }
    return { valid: true, payload: decoded };
  } catch (err) {
    const expired =
      err instanceof Error && err.name === "TokenExpiredError";
    return { valid: false, expired };
  }
}
