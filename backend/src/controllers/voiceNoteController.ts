import type { Request, Response } from "express";
import { randomUUID } from "crypto";
import Conversation from "../models/Conversation";
import AdminAdvisorConversation from "../models/AdminAdvisorConversation";
import {
  extractAuthToken,
  verifyAndLoadActor,
} from "../middleware/authMiddleware";
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_DURATION_MS,
  deleteAudioFile,
  normalizeAudioMimeType,
  readDecryptedAudioBuffer,
  sanitizeConversationForClient,
  sanitizeMessageForClient,
  signAudioStreamToken,
  uploadAudioBuffer,
  verifyAudioStreamToken,
} from "../services/audioStorageService";
import { getIO } from "../socket/ioInstance";

type VerifiedConversationActor =
  | { role: "user"; id: string }
  | { role: "advisor"; id: string };

type VerifiedAdminAdvisorActor =
  | { role: "admin"; id: string }
  | { role: "advisor"; id: string };

export async function resolveConversationActor(
  req: Request,
  conversation: { session_id: string; advisor_id: string; hidden_for_user?: boolean; hidden_for_advisor?: boolean },
  _options?: { allowSessionFromBody?: boolean },
): Promise<VerifiedConversationActor | null> {
  const token = extractAuthToken(req);
  if (!token) return null;

  const actor = await verifyAndLoadActor(token);
  if (!actor) return null;

  if (actor.role === "advisor" && conversation.advisor_id === actor.id) {
    return { role: "advisor", id: actor.id };
  }
  if (actor.role === "survivor" && conversation.session_id === actor.id) {
    return { role: "user", id: actor.id };
  }
  return null;
}

async function resolveAdminAdvisorActor(
  req: Request,
  conversation: { admin_id: string; advisor_id: string },
): Promise<VerifiedAdminAdvisorActor | null> {
  const token = extractAuthToken(req);
  if (!token) return null;

  const actor = await verifyAndLoadActor(token);
  if (!actor) return null;

  if (actor.role === "advisor" && conversation.advisor_id === actor.id) {
    return { role: "advisor", id: actor.id };
  }

  if (actor.role === "admin" && conversation.admin_id === actor.id) {
    return { role: "admin", id: actor.id };
  }

  return null;
}

type UploadedAudioRequest = Request & {
  file?: {
    fieldname: string;
    originalname: string;
    encoding: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  };
};

function validateUploadedAudio(req: UploadedAudioRequest):
  | {
      ok: true;
      buffer: Buffer;
      mimeType: string;
      durationMs: number;
      sizeBytes: number;
    }
  | { ok: false; status: number; message: string } {
  const file = req.file;
  if (!file || !file.buffer || file.size <= 0) {
    return {
      ok: false,
      status: 400,
      message: "Audio file is required.",
    };
  }

  if (file.size > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      status: 400,
      message: "Audio file exceeds the 5 MB size limit.",
    };
  }

  const fileMime = normalizeAudioMimeType(file.mimetype);
  if (!fileMime) {
    return {
      ok: false,
      status: 400,
      message: "Unsupported audio format.",
    };
  }

  const bodyMimeRaw = req.body?.mime_type;
  if (bodyMimeRaw !== undefined && bodyMimeRaw !== "") {
    const declaredMime = normalizeAudioMimeType(bodyMimeRaw);
    if (!declaredMime || declaredMime !== fileMime) {
      return {
        ok: false,
        status: 400,
        message: "Declared audio mime type is invalid or does not match the file.",
      };
    }
  }

  const durationMs = Number(req.body?.duration_ms);
  if (
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    durationMs > MAX_AUDIO_DURATION_MS
  ) {
    return {
      ok: false,
      status: 400,
      message: "Audio duration must be between 1 ms and 120 seconds.",
    };
  }

  return {
    ok: true,
    buffer: file.buffer,
    mimeType: fileMime,
    durationMs: Math.round(durationMs),
    sizeBytes: file.size,
  };
}

function buildStreamUrl(
  req: Request,
  prefix: string,
  conversationId: string,
  messageId: string,
  token: string,
): string {
  const host = req.get("host");
  const base = host ? `${req.protocol}://${host}` : "";
  return `${base}${prefix}/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/audio/stream?token=${encodeURIComponent(token)}`;
}

async function streamGridFsAudio(
  req: Request,
  res: Response,
  storageKey: string,
  mimeType: string,
  conversationId: string,
): Promise<void> {
  const result = await readDecryptedAudioBuffer(storageKey, conversationId);
  if (!result) {
    res.status(404).json({ success: false, message: "Audio file not found." });
    return;
  }

  const audioBuffer = result.buffer;
  const totalSize = audioBuffer.length;
  res.setHeader("Content-Type", mimeType || result.mime_type || "audio/webm");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      res.status(416).setHeader("Content-Range", `bytes */${totalSize}`).end();
      return;
    }

    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2]
      ? Math.min(Number.parseInt(match[2], 10), totalSize - 1)
      : totalSize - 1;

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end < start ||
      start >= totalSize
    ) {
      res.status(416).setHeader("Content-Range", `bytes */${totalSize}`).end();
      return;
    }

    const slice = audioBuffer.subarray(start, end + 1);
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
    res.setHeader("Content-Length", String(slice.length));
    res.end(slice);
    return;
  }

  res.status(200);
  res.setHeader("Content-Length", String(totalSize));
  res.end(audioBuffer);
}

/* ============================================================================
 * USER <-> ADVISOR CONVERSATION AUDIO HANDLERS
 * ========================================================================== */

export async function uploadConversationVoiceNote(
  req: Request,
  res: Response,
): Promise<void> {
  let uploadedStorageKey: string | null = null;

  try {
    const id = String(req.params.id || "").trim();
    const conversation = await Conversation.findOne({ conversation_id: id });
    if (!conversation) {
      res.status(404).json({ success: false, message: "Conversation not found." });
      return;
    }

    const actor = await resolveConversationActor(req, conversation, {
      allowSessionFromBody: true,
    });
    if (!actor) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    if (
      (actor.role === "user" && conversation.hidden_for_user) ||
      (actor.role === "advisor" && conversation.hidden_for_advisor)
    ) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    if (conversation.blocked_by_advisor) {
      res.status(403).json({
        success: false,
        message:
          "This conversation has been restricted by the advisor and reported for administrator review.",
      });
      return;
    }

    if (
      req.body?.sender &&
      req.body.sender !== actor.role
    ) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const validation = validateUploadedAudio(req);
    if (!validation.ok) {
      res.status(validation.status).json({
        success: false,
        message: validation.message,
      });
      return;
    }

    const replyTo =
      typeof req.body?.reply_to === "string" && req.body.reply_to.trim()
        ? req.body.reply_to.trim()
        : null;

    if (replyTo) {
      const target = conversation.messages.find(
        (m: { message_id: string; deleted?: boolean }) => m.message_id === replyTo,
      );
      if (!target || target.deleted) {
        res.status(400).json({
          success: false,
          message: "Cannot reply to an unavailable message.",
        });
        return;
      }
    }

    uploadedStorageKey = await uploadAudioBuffer(validation.buffer, {
      mime_type: validation.mimeType,
      duration_ms: validation.durationMs,
      size_bytes: validation.sizeBytes,
      conversation_id: id,
      sender_role: actor.role,
    });

    const newMessage = {
      message_id: randomUUID(),
      sender: actor.role,
      type: "audio" as const,
      text: "",
      audio: {
        storage_key: uploadedStorageKey,
        duration_ms: validation.durationMs,
        mime_type: validation.mimeType,
        size_bytes: validation.sizeBytes,
      },
      timestamp: new Date(),
      edited: false,
      deleted: false,
      deleted_at: null,
      deleted_for_user: false,
      deleted_for_advisor: false,
      seen_at: null,
      exclude_from_shared_context: true,
      reply_to: replyTo,
    };

    const $set: Record<string, unknown> = {};
    if (actor.role === "user") {
      $set.hidden_for_advisor = false;
      if (req.body?.urgent === "true" || req.body?.urgent === true) {
        $set.urgent = true;
      }
    }

    const update: Record<string, unknown> = {
      $push: { messages: newMessage },
    };
    if (Object.keys($set).length > 0) {
      update.$set = $set;
    }

    const updated = await Conversation.findOneAndUpdate(
      { conversation_id: id },
      update,
      { new: true },
    );

    if (!updated) {
      await deleteAudioFile(uploadedStorageKey);
      res.status(404).json({ success: false, message: "Conversation not found." });
      return;
    }

    // Saved cleanly; prevent catch cleanup from deleting the persisted object.
    uploadedStorageKey = null;

    const safeMessage = sanitizeMessageForClient(newMessage, id);
    const safeConversation = sanitizeConversationForClient(updated, actor.role);

    const io = getIO();
    if (io) {
      io.to(id).to(`user-advisor:${id}`).emit("new_message", {
        conversation_id: id,
        message: safeMessage,
      });
      io.to(`user:${updated.session_id}`).emit("conversation_updated", {
        conversation_id: id,
        message: safeMessage,
      });
      io.to(`advisor:${updated.advisor_id}`).emit("conversation_updated", {
        conversation_id: id,
        message: safeMessage,
      });
    }

    res.status(201).json({
      success: true,
      message: safeMessage,
      conversation: safeConversation,
    });
  } catch (err) {
    if (uploadedStorageKey) {
      try {
        await deleteAudioFile(uploadedStorageKey);
      } catch {
        // Already logged inside deleteAudioFile without exposing storage key
      }
    }
    console.error("Upload conversation voice note failed.");
    res.status(500).json({
      success: false,
      message: "Failed to upload voice note.",
    });
  }
}

export async function getConversationAudioUrl(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const conversationId = String(req.params.id || "").trim();
    const messageId = String(req.params.messageId || "").trim();

    const conversation = await Conversation.findOne({
      conversation_id: conversationId,
    });
    if (!conversation) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const actor = await resolveConversationActor(req, conversation);
    if (!actor) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    if (
      (actor.role === "user" && conversation.hidden_for_user) ||
      (actor.role === "advisor" && conversation.hidden_for_advisor)
    ) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    const message = conversation.messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );

    if (
      !message ||
      message.type !== "audio" ||
      !message.audio?.storage_key ||
      message.deleted ||
      (actor.role === "user" && message.deleted_for_user) ||
      (actor.role === "advisor" && message.deleted_for_advisor)
    ) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    const signed = signAudioStreamToken({
      kind: "conversation",
      conversation_id: conversationId,
      message_id: messageId,
      actor_role: actor.role,
      actor_id: actor.id,
    });

    const url = buildStreamUrl(
      req,
      "/api/conversations",
      conversationId,
      messageId,
      signed.token,
    );

    res.status(200).json({
      success: true,
      url,
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: message.audio.mime_type,
      duration_ms: message.audio.duration_ms,
    });
  } catch (err) {
    console.error("Get conversation audio URL failed.");
    res.status(500).json({
      success: false,
      message: "Failed to prepare audio playback.",
    });
  }
}

export async function streamConversationAudio(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const conversationId = String(req.params.id || "").trim();
    const messageId = String(req.params.messageId || "").trim();
    const token =
      typeof req.query.token === "string" ? req.query.token.trim() : "";

    const verified = verifyAudioStreamToken(token);
    if (!verified.valid) {
      if (verified.expired) {
        res.status(401).json({
          success: false,
          code: "AUDIO_TOKEN_EXPIRED",
          message: "Audio link expired.",
        });
        return;
      }
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const { payload } = verified;
    if (
      payload.kind !== "conversation" ||
      payload.conversation_id !== conversationId ||
      payload.message_id !== messageId
    ) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const conversation = await Conversation.findOne({
      conversation_id: conversationId,
    });
    if (!conversation) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    if (payload.actor_role === "user") {
      if (
        conversation.session_id !== payload.actor_id ||
        conversation.hidden_for_user
      ) {
        res.status(403).json({ success: false, message: "Forbidden." });
        return;
      }
    } else if (payload.actor_role === "advisor") {
      if (
        conversation.advisor_id !== payload.actor_id ||
        conversation.hidden_for_advisor
      ) {
        res.status(403).json({ success: false, message: "Forbidden." });
        return;
      }
    } else {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const message = conversation.messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );

    if (
      !message ||
      message.type !== "audio" ||
      !message.audio?.storage_key ||
      message.deleted ||
      (payload.actor_role === "user" && message.deleted_for_user) ||
      (payload.actor_role === "advisor" && message.deleted_for_advisor)
    ) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    await streamGridFsAudio(
      req,
      res,
      message.audio.storage_key,
      message.audio.mime_type,
      conversationId,
    );
  } catch (err) {
    console.error("Stream conversation audio failed.");
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: "Failed to stream audio." });
    }
  }
}

/* ============================================================================
 * ADMIN <-> ADVISOR CONVERSATION AUDIO HANDLERS
 * ========================================================================== */

export async function uploadAdminAdvisorVoiceNote(
  req: Request,
  res: Response,
): Promise<void> {
  let uploadedStorageKey: string | null = null;

  try {
    const conversationId = String(req.params.conversation_id || "").trim();
    const conversation = await AdminAdvisorConversation.findOne({
      conversation_id: conversationId,
    });
    if (!conversation) {
      res.status(404).json({ success: false, message: "Conversation not found." });
      return;
    }

    const actor = await resolveAdminAdvisorActor(req, conversation);
    if (!actor) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    if (req.body?.sender && req.body.sender !== actor.role) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const validation = validateUploadedAudio(req);
    if (!validation.ok) {
      res.status(validation.status).json({
        success: false,
        message: validation.message,
      });
      return;
    }

    let replyToPayload:
      | { message_id: string; text: string; sender: "admin" | "advisor" }
      | undefined;
    const replyToId =
      typeof req.body?.reply_to === "string" && req.body.reply_to.trim()
        ? req.body.reply_to.trim()
        : null;
    if (replyToId) {
      const target = conversation.messages.find(
        (m) => m.message_id === replyToId,
      );
      if (!target || target.deleted || target.deletedForEveryone) {
        res.status(400).json({
          success: false,
          message: "Cannot reply to an unavailable message.",
        });
        return;
      }
      replyToPayload = {
        message_id: target.message_id,
        text: target.type === "audio" ? "" : target.text,
        sender: target.sender,
      };
    }

    uploadedStorageKey = await uploadAudioBuffer(validation.buffer, {
      mime_type: validation.mimeType,
      duration_ms: validation.durationMs,
      size_bytes: validation.sizeBytes,
      conversation_id: conversationId,
      sender_role: actor.role,
    });

    const newMessage = {
      message_id: randomUUID(),
      sender: actor.role,
      type: "audio" as const,
      text: "",
      audio: {
        storage_key: uploadedStorageKey,
        duration_ms: validation.durationMs,
        mime_type: validation.mimeType,
        size_bytes: validation.sizeBytes,
      },
      timestamp: new Date(),
      ...(replyToPayload ? { replyTo: replyToPayload } : {}),
      edited: false,
      deleted: false,
      deletedForAdmin: false,
      deletedForAdvisor: false,
      deletedForEveryone: false,
      exclude_from_shared_context: true,
      deliveredAt: new Date(),
    };

    const updated = await AdminAdvisorConversation.findOneAndUpdate(
      { conversation_id: conversationId },
      {
        $push: { messages: newMessage },
        $set: {
          deletedForAdmin: false,
          deletedForAdvisor: false,
        },
      },
      { new: true },
    );

    if (!updated) {
      await deleteAudioFile(uploadedStorageKey);
      res.status(404).json({ success: false, message: "Conversation not found." });
      return;
    }

    uploadedStorageKey = null;

    const safeMessage = sanitizeMessageForClient(newMessage, conversationId);
    const safeConversation = sanitizeConversationForClient(updated, actor.role);

    const io = getIO();
    if (io) {
      io.to(conversationId).to(`admin-advisor:${conversationId}`).emit("new_message", {
        conversation_id: conversationId,
        message: safeMessage,
      });
    }

    res.status(201).json({
      success: true,
      message: safeMessage,
      conversation: safeConversation,
    });
  } catch (err) {
    if (uploadedStorageKey) {
      try {
        await deleteAudioFile(uploadedStorageKey);
      } catch {
        // Logged inside deleteAudioFile
      }
    }
    console.error("Upload admin-advisor voice note failed.");
    res.status(500).json({
      success: false,
      message: "Failed to upload voice note.",
    });
  }
}

export async function getAdminAdvisorAudioUrl(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const conversationId = String(req.params.conversation_id || "").trim();
    const messageId = String(req.params.message_id || "").trim();

    const conversation = await AdminAdvisorConversation.findOne({
      conversation_id: conversationId,
    });
    if (!conversation) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const actor = await resolveAdminAdvisorActor(req, conversation);
    if (!actor) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    if (
      (actor.role === "admin" && conversation.deletedForAdmin) ||
      (actor.role === "advisor" && conversation.deletedForAdvisor)
    ) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    const message = conversation.messages.find(
      (m) => m.message_id === messageId,
    );

    if (
      !message ||
      message.type !== "audio" ||
      !message.audio?.storage_key ||
      message.deleted ||
      message.deletedForEveryone ||
      (actor.role === "admin" && message.deletedForAdmin) ||
      (actor.role === "advisor" && message.deletedForAdvisor)
    ) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    const signed = signAudioStreamToken({
      kind: "admin_advisor",
      conversation_id: conversationId,
      message_id: messageId,
      actor_role: actor.role,
      actor_id: actor.id,
    });

    const url = buildStreamUrl(
      req,
      "/api/advisor-admin-conversations",
      conversationId,
      messageId,
      signed.token,
    );

    res.status(200).json({
      success: true,
      url,
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: message.audio.mime_type,
      duration_ms: message.audio.duration_ms,
    });
  } catch (err) {
    console.error("Get admin-advisor audio URL failed.");
    res.status(500).json({
      success: false,
      message: "Failed to prepare audio playback.",
    });
  }
}

export async function streamAdminAdvisorAudio(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const conversationId = String(req.params.conversation_id || "").trim();
    const messageId = String(req.params.message_id || "").trim();
    const token =
      typeof req.query.token === "string" ? req.query.token.trim() : "";

    const verified = verifyAudioStreamToken(token);
    if (!verified.valid) {
      if (verified.expired) {
        res.status(401).json({
          success: false,
          code: "AUDIO_TOKEN_EXPIRED",
          message: "Audio link expired.",
        });
        return;
      }
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const { payload } = verified;
    if (
      payload.kind !== "admin_advisor" ||
      payload.conversation_id !== conversationId ||
      payload.message_id !== messageId
    ) {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const conversation = await AdminAdvisorConversation.findOne({
      conversation_id: conversationId,
    });
    if (!conversation) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    if (payload.actor_role === "admin") {
      if (
        conversation.admin_id !== payload.actor_id ||
        conversation.deletedForAdmin
      ) {
        res.status(403).json({ success: false, message: "Forbidden." });
        return;
      }
    } else if (payload.actor_role === "advisor") {
      if (
        conversation.advisor_id !== payload.actor_id ||
        conversation.deletedForAdvisor
      ) {
        res.status(403).json({ success: false, message: "Forbidden." });
        return;
      }
    } else {
      res.status(403).json({ success: false, message: "Forbidden." });
      return;
    }

    const message = conversation.messages.find(
      (m) => m.message_id === messageId,
    );

    if (
      !message ||
      message.type !== "audio" ||
      !message.audio?.storage_key ||
      message.deleted ||
      message.deletedForEveryone ||
      (payload.actor_role === "admin" && message.deletedForAdmin) ||
      (payload.actor_role === "advisor" && message.deletedForAdvisor)
    ) {
      res.status(404).json({ success: false, message: "Audio not available." });
      return;
    }

    await streamGridFsAudio(
      req,
      res,
      message.audio.storage_key,
      message.audio.mime_type,
      conversationId,
    );
  } catch (err) {
    console.error("Stream admin-advisor audio failed.");
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: "Failed to stream audio." });
    }
  }
}
