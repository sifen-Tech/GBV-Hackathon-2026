import type { Request, Response } from "express";
import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { AuthenticatedRequest } from "../middleware/authMiddleware";
import { DEFAULT_EMERGENCY_CONTACTS } from "../config/emergencyContacts";
import { AnonymousReportAccess } from "../models/AnonymousReportAccess";
import Conversation from "../models/Conversation";
import { EmergencyContact } from "../models/EmergencyContact";
import { Report, type IReportAttachment, type ReporterRole } from "../models/Report";
import { ReportConversation } from "../models/ReportConversation";
import { ReportDraft } from "../models/ReportDraft";
import { Session } from "../models/Session";
import { UserNotification } from "../models/UserNotification";
import { decryptConversationMessageText } from "../services/crypto/recordCryptoService";
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_DURATION_MS,
  deleteAudioFile,
  deleteAudioFilesForMessages,
  getAudioFileMetadata,
  normalizeAudioMimeType,
  openAudioDownloadStream,
  sanitizeMessageForClient,
  signAudioStreamToken,
  uploadAudioBuffer,
  verifyAudioStreamToken,
} from "../services/audioStorageService";
import {
  MAX_EVIDENCE_FILES_PER_REPORT,
  MAX_EVIDENCE_TOTAL_BYTES,
  deleteEvidenceFile,
  getEvidenceFileMetadata,
  openEvidenceDownloadStream,
  sanitizeAttachmentForClient,
  signEvidenceStreamToken,
  uploadEvidenceBuffer,
  validateAndPrepareEvidenceBuffer,
  verifyEvidenceStreamToken,
} from "../services/evidenceStorageService";
import { recordReportAudit } from "../services/reportAuditService";
import {
  sanitizeAnonymousReportConversationForRetrieval,
  sanitizeAnonymousReportForRetrieval,
  sanitizeDraftForSurvivor,
  sanitizeReportConversationForClient,
  sanitizeReportForSurvivor,
  sanitizeText,
  VALID_REPORTER_ROLES,
} from "../services/reportSanitizer";
import {
  evaluateGbvScreening,
  validateScreeningAnswers,
} from "../services/reportScreening";
import { getIO } from "../socket/ioInstance";
import {
  createWithUniqueId,
  generateRecoveryCode,
  normalizeRecoveryCode,
} from "../utils/idGenerator";

interface UploadedMulterFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

function buildUrl(req: Request, pathAndQuery: string): string {
  const host = req.get("host");
  const base = host ? `${req.protocol}://${host}` : "";
  return `${base}${pathAndQuery}`;
}

function parseReporterRole(rawRole: unknown, rawOther: unknown): {
  ok: true;
  role: ReporterRole;
  other: string;
} | { ok: false; message: string } {
  if (
    typeof rawRole !== "string" ||
    !(VALID_REPORTER_ROLES as readonly string[]).includes(rawRole)
  ) {
    return { ok: false, message: "Please select your relationship to the incident." };
  }
  const role = rawRole as ReporterRole;
  const other = role === "other" ? sanitizeText(rawOther, 120) : "";
  if (role === "other" && !other) {
    return { ok: false, message: "Please specify your relationship." };
  }
  return { ok: true, role, other };
}

function parseJsonField(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

async function cleanupStoredEvidenceKeys(keys: string[]): Promise<void> {
  for (const key of keys) {
    await deleteEvidenceFile(key).catch(() => {});
  }
}

async function processUploadedEvidenceFiles(
  files: UploadedMulterFile[],
): Promise<
  | { ok: true; attachments: IReportAttachment[]; uploadedKeys: string[] }
  | { ok: false; message: string }
> {
  if (files.length > MAX_EVIDENCE_FILES_PER_REPORT) {
    return { ok: false, message: "You can attach up to 10 files per report." };
  }

  let totalBytes = 0;
  const prepared: Array<{
    buffer: Buffer;
    mimeType: string;
    category: IReportAttachment["category"];
    exifStripped: boolean;
    displayName: string;
    sizeBytes: number;
  }> = [];

  for (const file of files) {
    const check = validateAndPrepareEvidenceBuffer({
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    });
    if (!check.ok) {
      return { ok: false, message: check.message };
    }
    totalBytes += check.sizeBytes;
    if (totalBytes > MAX_EVIDENCE_TOTAL_BYTES) {
      return {
        ok: false,
        message: "Total evidence attachments exceed the 25 MB limit per report.",
      };
    }
    prepared.push(check);
  }

  const uploadedKeys: string[] = [];
  const attachments: IReportAttachment[] = [];

  try {
    for (const item of prepared) {
      const storageKey = await uploadEvidenceBuffer(item.buffer, {
        mime_type: item.mimeType,
        category: item.category,
        size_bytes: item.sizeBytes,
        exif_stripped: item.exifStripped,
      });
      uploadedKeys.push(storageKey);
      attachments.push({
        attachment_id: randomUUID(),
        display_name: item.displayName,
        mime_type: item.mimeType,
        category: item.category,
        size_bytes: item.sizeBytes,
        storage_key: storageKey,
        exif_stripped: item.exifStripped,
        uploaded_at: new Date(),
      });
    }
    return { ok: true, attachments, uploadedKeys };
  } catch {
    await cleanupStoredEvidenceKeys(uploadedKeys);
    return { ok: false, message: "Failed to store evidence attachments safely." };
  }
}

// ============================================================================
// PUBLIC EMERGENCY CONTACTS (accessible without login)
// ============================================================================

export async function getEmergencyContacts(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const existingCount = await EmergencyContact.countDocuments();
    if (existingCount === 0) {
      await EmergencyContact.insertMany(
        DEFAULT_EMERGENCY_CONTACTS.map((c) => ({ ...c, active: true })),
      ).catch(() => {});
    }

    const contacts = await EmergencyContact.find({ active: true })
      .sort({ sort_order: 1, name: 1 })
      .select("contact_id label_key name number availability notes sort_order")
      .lean();

    res.status(200).json({
      success: true,
      contacts: contacts.length > 0 ? contacts : DEFAULT_EMERGENCY_CONTACTS,
    });
  } catch {
    res.status(200).json({
      success: true,
      contacts: DEFAULT_EMERGENCY_CONTACTS,
    });
  }
}

export async function adminGetEmergencyContacts(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    const existingCount = await EmergencyContact.countDocuments();
    if (existingCount === 0) {
      await EmergencyContact.insertMany(
        DEFAULT_EMERGENCY_CONTACTS.map((c) => ({ ...c, active: true })),
      ).catch(() => {});
    }

    const contacts = await EmergencyContact.find()
      .sort({ sort_order: 1, name: 1 })
      .lean();
    res.status(200).json({ success: true, contacts });
  } catch {
    res.status(500).json({ message: "Failed to load emergency contacts." });
  }
}

export async function adminUpdateEmergencyContact(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const contactId = sanitizeText(req.params.contact_id, 80);
    const name = sanitizeText(req.body?.name, 120);
    const number = sanitizeText(req.body?.number, 60);
    const availability = sanitizeText(req.body?.availability, 60) || "24/7";
    const notes = sanitizeText(req.body?.notes, 300);
    const active = req.body?.active !== undefined ? Boolean(req.body.active) : true;

    if (!contactId || !name || !number) {
      res.status(400).json({ message: "Contact ID, name, and number are required." });
      return;
    }

    const updated = await EmergencyContact.findOneAndUpdate(
      { contact_id: contactId },
      { $set: { name, number, availability, notes, active } },
      { new: true, upsert: true },
    ).lean();

    res.status(200).json({ success: true, contact: updated });
  } catch {
    res.status(500).json({ message: "Failed to update emergency contact." });
  }
}

// ============================================================================
// SCREENING EVALUATION (SURVIVOR ONLY)
// ============================================================================

export async function evaluateScreening(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  const parsed = validateScreeningAnswers(req.body);
  if (!parsed.ok) {
    res.status(400).json({ success: false, message: parsed.message });
    return;
  }

  const result = evaluateGbvScreening(parsed.answers);
  res.status(200).json({
    success: true,
    answers: parsed.answers,
    ...result,
  });
}

// ============================================================================
// PRIVATE DRAFTS FOR CHAT & LETTER (SURVIVOR ONLY)
// ============================================================================

export async function getMyDrafts(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const drafts = await ReportDraft.find({ safelink_id: safelinkId }).sort({
      updated_at: -1,
    });

    res.status(200).json({
      success: true,
      drafts: drafts.map(sanitizeDraftForSurvivor),
    });
  } catch {
    res.status(500).json({ message: "Failed to load saved drafts." });
  }
}

export async function saveDraft(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const method = req.params.method;
    if (method !== "chat" && method !== "letter") {
      res.status(400).json({ message: "Draft method must be chat or letter." });
      return;
    }

    const body = req.body ?? {};
    const rawRole = body.reporter_role ?? "survivor";
    const reporterRole: ReporterRole = (
      VALID_REPORTER_ROLES as readonly string[]
    ).includes(rawRole)
      ? (rawRole as ReporterRole)
      : "survivor";
    const reporterRoleOther =
      reporterRole === "other" ? sanitizeText(body.reporter_role_other, 120) : "";

    let screeningPayload: { answers: any; outcome: "potential_gbv" | "unclear"; evaluated_at: Date } | undefined;
    if (body.screening_answers) {
      const validated = validateScreeningAnswers(body.screening_answers);
      if (validated.ok) {
        const evaluated = evaluateGbvScreening(validated.answers);
        if (evaluated.outcome !== "not_within_scope") {
          screeningPayload = {
            answers: validated.answers,
            outcome: evaluated.outcome,
            evaluated_at: new Date(),
          };
        }
      }
    }

    const updateSet: Record<string, unknown> = {
      reporter_role: reporterRole,
      reporter_role_other: reporterRoleOther,
    };

    if (screeningPayload) {
      updateSet.screening = screeningPayload;
    }

    if (method === "letter") {
      if (body.letter_title !== undefined) {
        updateSet.letter_title = sanitizeText(body.letter_title, 200);
      }
      if (body.letter_body !== undefined) {
        updateSet.letter_body = sanitizeText(body.letter_body, 15000);
      }
    }

    if (method === "chat" && Array.isArray(body.append_text_messages)) {
      // Optional sync of typed text messages
      const textMsgs = (body.append_text_messages as unknown[])
        .filter(
          (m: unknown): m is { text: string; message_id?: string } =>
            Boolean(m && typeof (m as { text?: unknown }).text === "string" && (m as { text: string }).text.trim()),
        )
        .map((m: { text: string; message_id?: string }) => ({
          message_id:
            typeof m.message_id === "string" && m.message_id.trim()
              ? m.message_id.trim()
              : randomUUID(),
          sender: "user" as const,
          type: "text" as const,
          text: sanitizeText(m.text, 4000),
          timestamp: new Date(),
        }));
      if (textMsgs.length > 0) {
        await ReportDraft.findOneAndUpdate(
          { safelink_id: safelinkId, method },
          {
            $setOnInsert: { draft_id: randomUUID(), safelink_id: safelinkId, method },
            $set: updateSet,
            $push: { chat_messages: { $each: textMsgs } },
          },
          { new: true, upsert: true },
        );
        const saved = await ReportDraft.findOne({ safelink_id: safelinkId, method });
        res.status(200).json({
          success: true,
          draft: sanitizeDraftForSurvivor(saved),
        });
        return;
      }
    }

    const draft = await ReportDraft.findOneAndUpdate(
      { safelink_id: safelinkId, method },
      {
        $setOnInsert: { draft_id: randomUUID(), safelink_id: safelinkId, method },
        $set: updateSet,
      },
      { new: true, upsert: true },
    );

    res.status(200).json({
      success: true,
      draft: sanitizeDraftForSurvivor(draft),
    });
  } catch {
    res.status(500).json({ message: "Failed to save draft." });
  }
}

export async function addDraftChatMessage(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    const text = sanitizeText(req.body?.text, 4000);

    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    if (!text) {
      res.status(400).json({ message: "Message text is required." });
      return;
    }

    const draft = await ReportDraft.findOneAndUpdate(
      { draft_id: draftId, safelink_id: safelinkId, method: "chat" },
      {
        $push: {
          chat_messages: {
            message_id: randomUUID(),
            sender: "user",
            type: "text",
            text,
            timestamp: new Date(),
          },
        },
      },
      { new: true },
    );

    if (!draft) {
      res.status(404).json({ message: "Draft not found." });
      return;
    }

    res.status(200).json({
      success: true,
      draft: sanitizeDraftForSurvivor(draft),
    });
  } catch {
    res.status(500).json({ message: "Failed to add message to draft." });
  }
}

export async function deleteDraftChatMessage(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    const messageId = sanitizeText(req.params.messageId, 100);

    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: safelinkId,
      method: "chat",
    });

    if (!draft) {
      res.status(404).json({ message: "Draft not found." });
      return;
    }

    const target = draft.chat_messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );
    if (!target) {
      res.status(404).json({ message: "Message not found in draft." });
      return;
    }

    if (target.type === "audio" && target.audio?.storage_key) {
      await deleteAudioFile(target.audio.storage_key);
    }

    draft.chat_messages = draft.chat_messages.filter(
      (m: { message_id: string }) => m.message_id !== messageId,
    );
    await draft.save();

    res.status(200).json({
      success: true,
      draft: sanitizeDraftForSurvivor(draft),
    });
  } catch {
    res.status(500).json({ message: "Failed to remove message from draft." });
  }
}

export async function uploadDraftAttachment(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  let uploadedKey: string | null = null;
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: safelinkId,
    });
    if (!draft) {
      res.status(404).json({ message: "Draft not found." });
      return;
    }

    if (draft.attachments.length >= MAX_EVIDENCE_FILES_PER_REPORT) {
      res.status(400).json({ message: "You can attach up to 10 files per report." });
      return;
    }

    const file = (req as Request & { file?: UploadedMulterFile }).file;
    if (!file) {
      res.status(400).json({ message: "Evidence file is required." });
      return;
    }

    const check = validateAndPrepareEvidenceBuffer({
      buffer: file.buffer,
      mimetype: file.mimetype,
      originalname: file.originalname,
    });
    if (!check.ok) {
      res.status(400).json({ message: check.message });
      return;
    }

    const currentBytes = draft.attachments.reduce(
      (sum: number, a: IReportAttachment) => sum + (a.size_bytes || 0),
      0,
    );
    if (currentBytes + check.sizeBytes > MAX_EVIDENCE_TOTAL_BYTES) {
      res.status(400).json({
        message: "Total evidence attachments exceed the 25 MB limit per report.",
      });
      return;
    }

    uploadedKey = await uploadEvidenceBuffer(check.buffer, {
      mime_type: check.mimeType,
      category: check.category,
      size_bytes: check.sizeBytes,
      exif_stripped: check.exifStripped,
    });

    draft.attachments.push({
      attachment_id: randomUUID(),
      display_name: check.displayName,
      mime_type: check.mimeType,
      category: check.category,
      size_bytes: check.sizeBytes,
      storage_key: uploadedKey,
      exif_stripped: check.exifStripped,
      uploaded_at: new Date(),
    });
    await draft.save();
    uploadedKey = null;

    res.status(201).json({
      success: true,
      draft: sanitizeDraftForSurvivor(draft),
    });
  } catch {
    if (uploadedKey) {
      await deleteEvidenceFile(uploadedKey).catch(() => {});
    }
    res.status(500).json({ message: "Failed to upload evidence file." });
  }
}

export async function deleteDraftAttachment(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    const attachmentId = sanitizeText(req.params.attachmentId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: safelinkId,
    });
    if (!draft) {
      res.status(404).json({ message: "Draft not found." });
      return;
    }

    const target = draft.attachments.find(
      (a: IReportAttachment) => a.attachment_id === attachmentId,
    );
    if (!target) {
      res.status(404).json({ message: "Attachment not found." });
      return;
    }

    await deleteEvidenceFile(target.storage_key);
    draft.attachments = draft.attachments.filter(
      (a: IReportAttachment) => a.attachment_id !== attachmentId,
    );
    await draft.save();

    res.status(200).json({
      success: true,
      draft: sanitizeDraftForSurvivor(draft),
    });
  } catch {
    res.status(500).json({ message: "Failed to remove attachment." });
  }
}

export async function uploadDraftVoiceNote(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  let uploadedKey: string | null = null;
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: safelinkId,
      method: "chat",
    });
    if (!draft) {
      res.status(404).json({ message: "Chat draft not found." });
      return;
    }

    const file = (req as Request & { file?: UploadedMulterFile }).file;
    if (!file || !file.buffer || file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
      res.status(400).json({ message: "Valid voice recording under 5 MB is required." });
      return;
    }

    const mimeType = normalizeAudioMimeType(file.mimetype);
    if (!mimeType) {
      res.status(400).json({ message: "Unsupported audio format." });
      return;
    }

    const durationMs = Number(req.body?.duration_ms);
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > MAX_AUDIO_DURATION_MS) {
      res.status(400).json({ message: "Audio duration must be between 1 ms and 120 seconds." });
      return;
    }

    uploadedKey = await uploadAudioBuffer(file.buffer, {
      mime_type: mimeType,
      duration_ms: Math.round(durationMs),
      size_bytes: file.size,
      conversation_id: draftId,
      sender_role: "user",
    });

    const msg = {
      message_id: randomUUID(),
      sender: "user" as const,
      type: "audio" as const,
      text: "",
      audio: {
        storage_key: uploadedKey,
        duration_ms: Math.round(durationMs),
        mime_type: mimeType,
        size_bytes: file.size,
      },
      timestamp: new Date(),
    };

    draft.chat_messages.push(msg);
    await draft.save();
    uploadedKey = null;

    res.status(201).json({
      success: true,
      message: sanitizeMessageForClient(msg),
      draft: sanitizeDraftForSurvivor(draft),
    });
  } catch {
    if (uploadedKey) {
      await deleteAudioFile(uploadedKey).catch(() => {});
    }
    res.status(500).json({ message: "Failed to store draft voice recording." });
  }
}

export async function getDraftAudioUrl(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    const messageId = sanitizeText(req.params.messageId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: safelinkId,
    });
    if (!draft) {
      res.status(404).json({ message: "Draft not found." });
      return;
    }

    const msg = draft.chat_messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );
    if (!msg || msg.type !== "audio" || !msg.audio?.storage_key) {
      res.status(404).json({ message: "Voice note not available." });
      return;
    }

    const signed = signAudioStreamToken({
      kind: "report_draft",
      conversation_id: draftId,
      message_id: messageId,
      actor_role: "user",
      actor_id: safelinkId,
    });

    res.status(200).json({
      success: true,
      url: buildUrl(
        req,
        `/api/reports/drafts/${encodeURIComponent(draftId)}/audio/${encodeURIComponent(messageId)}/stream?token=${encodeURIComponent(signed.token)}`,
      ),
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: msg.audio.mime_type,
      duration_ms: msg.audio.duration_ms,
    });
  } catch {
    res.status(500).json({ message: "Failed to prepare audio playback." });
  }
}

export async function streamDraftAudio(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const draftId = sanitizeText(req.params.draftId, 100);
    const messageId = sanitizeText(req.params.messageId, 100);
    const token = typeof req.query.token === "string" ? req.query.token.trim() : "";

    const verified = verifyAudioStreamToken(token);
    if (!verified.valid) {
      res.status(verified.expired ? 401 : 403).json({
        success: false,
        message: verified.expired ? "Audio link expired." : "Forbidden.",
      });
      return;
    }

    const { payload } = verified;
    if (
      payload.kind !== "report_draft" ||
      payload.conversation_id !== draftId ||
      payload.message_id !== messageId ||
      payload.actor_role !== "user"
    ) {
      res.status(403).json({ message: "Forbidden." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: payload.actor_id,
    });
    const msg = draft?.chat_messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );
    if (!msg || msg.type !== "audio" || !msg.audio?.storage_key) {
      res.status(404).json({ message: "Audio not available." });
      return;
    }

    const meta = await getAudioFileMetadata(msg.audio.storage_key);
    if (!meta) {
      res.status(404).json({ message: "Audio not found." });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", msg.audio.mime_type || meta.mime_type || "audio/webm");
    res.setHeader("Content-Length", String(meta.length));
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    openAudioDownloadStream(msg.audio.storage_key).pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(500).json({ message: "Failed to stream audio." });
    }
  }
}

export async function deleteDraft(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: safelinkId,
    });
    if (!draft) {
      res.status(404).json({ message: "Draft not found." });
      return;
    }

    await cleanupStoredEvidenceKeys(
      draft.attachments.map((a: IReportAttachment) => a.storage_key),
    );
    await deleteAudioFilesForMessages(draft.chat_messages);
    await ReportDraft.deleteOne({ _id: draft._id });

    res.status(200).json({
      success: true,
      message: "Draft deleted permanently.",
    });
  } catch {
    res.status(500).json({ message: "Failed to delete draft." });
  }
}

// ============================================================================
// REPORT SUBMISSION (URGENT, FORM, CHAT DRAFT, LETTER DRAFT)
// ============================================================================

export async function submitReport(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  let uploadedKeys: string[] = [];
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const body = req.body ?? {};
    const type = body.type === "urgent" ? "urgent" : "normal";
    const method = body.method;

    if (
      type === "urgent" &&
      method !== "urgent_form" &&
      method !== undefined
    ) {
      res.status(400).json({ message: "Urgent reports use urgent_form." });
      return;
    }

    if (
      type === "normal" &&
      method !== "form" &&
      method !== "chat" &&
      method !== "letter"
    ) {
      res.status(400).json({ message: "Invalid reporting method." });
      return;
    }

    const resolvedMethod = type === "urgent" ? "urgent_form" : method;

    // Validate screening for normal reports
    let screeningRecord: {
      answers: any;
      outcome: "potential_gbv" | "unclear";
      evaluated_at: Date;
    } | null = null;
    let needsHumanReview = false;

    if (type === "normal") {
      const rawScreening = parseJsonField(body.screening_answers);
      const validated = validateScreeningAnswers(rawScreening);
      if (!validated.ok) {
        res.status(400).json({ message: validated.message });
        return;
      }
      const evaluation = evaluateGbvScreening(validated.answers);
      if (evaluation.outcome === "not_within_scope") {
        res.status(400).json({
          message:
            "Based on your screening responses, this situation does not appear to fall within the GBV reporting scope. Please review your answers or use Urgent Help or Advisor Chat.",
        });
        return;
      }
      needsHumanReview = evaluation.needs_human_review;
      screeningRecord = {
        answers: validated.answers,
        outcome: evaluation.outcome,
        evaluated_at: new Date(),
      };
    }

    let reporterRole: ReporterRole = "survivor";
    let reporterRoleOther = "";
    if (type === "normal") {
      const roleCheck = parseReporterRole(
        body.reporter_role,
        body.reporter_role_other,
      );
      if (!roleCheck.ok) {
        res.status(400).json({ message: roleCheck.message });
        return;
      }
      reporterRole = roleCheck.role;
      reporterRoleOther = roleCheck.other;
    } else if (
      typeof body.reporter_role === "string" &&
      (VALID_REPORTER_ROLES as readonly string[]).includes(body.reporter_role)
    ) {
      reporterRole = body.reporter_role as ReporterRole;
      if (reporterRole === "other") {
        reporterRoleOther = sanitizeText(body.reporter_role_other, 120);
      }
    }

    const files = ((req as Request & { files?: UploadedMulterFile[] }).files ??
      []) as UploadedMulterFile[];

    const content: Record<string, unknown> = {};
    let attachments: IReportAttachment[] = [];
    let initialConversationMessages: any[] = [];
    let draftToDeleteId: string | null = null;

    if (resolvedMethod === "urgent_form") {
      const shortMessage = sanitizeText(body.short_message, 4000);
      const locationText = sanitizeText(body.location_text, 400);
      const preferredSafeContact = sanitizeText(body.preferred_safe_contact, 300);

      if (!shortMessage) {
        res.status(400).json({ message: "Please write a brief message describing how we can help." });
        return;
      }

      content.short_message = shortMessage;
      content.location_text = locationText;
      content.preferred_safe_contact = preferredSafeContact;
    } else if (resolvedMethod === "form") {
      const whatHappened = sanitizeText(body.what_happened, 10000);
      const where = sanitizeText(body.where, 500);
      const whenText = sanitizeText(body.when_text, 200);
      const whenType = body.when_type === "exact" ? "exact" : "approximate";
      const whoInvolved = sanitizeText(body.who_involved, 1000);
      const additionalDetails = sanitizeText(body.additional_details, 5000);

      if (!whatHappened) {
        res.status(400).json({ message: "Please describe what happened." });
        return;
      }

      content.what_happened = whatHappened;
      content.where = where;
      content.when_text = whenText;
      content.when_type = whenType;
      content.who_involved = whoInvolved;
      content.additional_details = additionalDetails;

      if (files.length > 0) {
        const processed = await processUploadedEvidenceFiles(files);
        if (!processed.ok) {
          res.status(400).json({ message: processed.message });
          return;
        }
        attachments = processed.attachments;
        uploadedKeys = processed.uploadedKeys;
      }
    } else if (resolvedMethod === "letter" || resolvedMethod === "chat") {
      // Confirm submission of private draft (or direct letter payload)
      if (body.confirmed !== true && body.confirmed !== "true") {
        res.status(400).json({
          message: "Please review your report and confirm submission.",
        });
        return;
      }

      const draftId = sanitizeText(body.draft_id, 100);
      const draft = draftId
        ? await ReportDraft.findOne({
            draft_id: draftId,
            safelink_id: safelinkId,
            method: resolvedMethod,
          })
        : null;

      if (resolvedMethod === "letter") {
        const letterTitle = sanitizeText(
          body.letter_title ?? draft?.letter_title,
          200,
        );
        const letterBody = sanitizeText(
          body.letter_body ?? draft?.letter_body,
          15000,
        );
        if (!letterBody) {
          res.status(400).json({ message: "Please write your report before submitting." });
          return;
        }
        content.letter_title = letterTitle;
        content.letter_body = letterBody;
      } else {
        if (!draft || draft.chat_messages.length === 0) {
          res.status(400).json({
            message: "Please add at least one message or voice note before confirming submission.",
          });
          return;
        }

        const textPreview = draft.chat_messages
          .filter((m: any) => m.type === "text" && m.text)
          .map((m: any) => m.text)
          .join("\n")
          .slice(0, 4000);
        content.chat_summary =
          textPreview || `Voice report (${draft.chat_messages.length} item(s))`;

        initialConversationMessages = draft.chat_messages.map((m: any) => ({
          message_id: m.message_id || randomUUID(),
          sender: "user" as const,
          type: m.type,
          message_kind: "message" as const,
          text: m.text || "",
          audio: m.audio
            ? {
                storage_key: m.audio.storage_key,
                duration_ms: m.audio.duration_ms,
                mime_type: m.audio.mime_type,
                size_bytes: m.audio.size_bytes,
              }
            : undefined,
          timestamp: m.timestamp || new Date(),
          deleted: false,
          deleted_at: null,
          seen_at: null,
          reply_to: null,
        }));
      }

      if (draft) {
        attachments = draft.attachments.map((a: any) => ({
          attachment_id: a.attachment_id,
          display_name: a.display_name,
          mime_type: a.mime_type,
          category: a.category,
          size_bytes: a.size_bytes,
          storage_key: a.storage_key,
          exif_stripped: Boolean(a.exif_stripped),
          uploaded_at: a.uploaded_at || new Date(),
        }));
        draftToDeleteId = draft.draft_id;
      }

      if (files.length > 0) {
        const processed = await processUploadedEvidenceFiles(files);
        if (!processed.ok) {
          res.status(400).json({ message: processed.message });
          return;
        }
        if (attachments.length + processed.attachments.length > MAX_EVIDENCE_FILES_PER_REPORT) {
          await cleanupStoredEvidenceKeys(processed.uploadedKeys);
          res.status(400).json({ message: "You can attach up to 10 files per report." });
          return;
        }
        attachments = [...attachments, ...processed.attachments];
        uploadedKeys = processed.uploadedKeys;
      }
    }

    const session = await Session.findOne({ safelink_id: safelinkId })
      .select("account_type")
      .lean();
    const isAnonymousAccount =
      (session?.account_type ?? "anonymous") !== "confidential";

    // Optionally include excerpt of a temporary advisor conversation in the submitted report
    const includedConvoId = sanitizeText(
      body.included_advisor_conversation_id,
      100,
    );
    if (includedConvoId) {
      const advisorConvo = await Conversation.findOne({
        conversation_id: includedConvoId,
        session_id: safelinkId,
      }).lean();
      if (advisorConvo && Array.isArray(advisorConvo.messages)) {
        const textExcerpt = advisorConvo.messages
          .filter((m: any) => !m.deleted && (m.type ?? "text") === "text" && m.text)
          .slice(-20)
          .map((m: any) => {
            const plain = decryptConversationMessageText(
              m.text,
              advisorConvo.conversation_id,
            );
            const label = m.sender === "advisor" ? "Advisor" : "User";
            return `${label}: ${plain}`;
          })
          .join("\n")
          .slice(0, 8000);
        if (textExcerpt) {
          content.included_advisor_summary = textExcerpt;
        }
      }
    }

    const now = new Date();
    const reportId = randomUUID();

    const report = await createWithUniqueId(
      "RPT",
      async (referenceNumber) =>
        Report.create({
          report_id: reportId,
          reference_number: referenceNumber,
          safelink_id: safelinkId,
          is_anonymous_report: isAnonymousAccount,
          type,
          method: resolvedMethod,
          reporter_role: reporterRole,
          reporter_role_other: reporterRoleOther,
          screening: screeningRecord,
          content,
          attachments,
          status: "Submitted",
          urgent: type === "urgent",
          needs_human_review: needsHumanReview,
          assigned_reviewer_id: null,
          claimed_at: null,
          submitted_at: now,
          referral_info: null,
          status_history: [
            {
              status: "Submitted",
              changed_by_role: "survivor",
              changed_by_id: safelinkId,
              note: "",
              changed_at: now,
            },
          ],
          internal_actions: [],
          unread_for_user: 0,
        }),
      "reference_number",
    );

    uploadedKeys = [];

    let reportRecoveryCode: string | null = null;
    if (isAnonymousAccount) {
      reportRecoveryCode = generateRecoveryCode();
      const recoveryHash = await bcrypt.hash(
        normalizeRecoveryCode(reportRecoveryCode),
        10,
      );
      await AnonymousReportAccess.create({
        report_id: report.report_id,
        reference_number: report.reference_number.toUpperCase(),
        recovery_code_hash: recoveryHash,
        failed_attempts: 0,
        lockout_until: null,
        created_at: now,
      });
    }

    await ReportConversation.create({
      report_id: report.report_id,
      reference_number: report.reference_number,
      safelink_id: safelinkId,
      assigned_reviewer_id: null,
      messages: initialConversationMessages,
    });

    if (draftToDeleteId) {
      await ReportDraft.deleteOne({
        draft_id: draftToDeleteId,
        safelink_id: safelinkId,
      }).catch(() => {});
    }

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: safelinkId,
      actor_role: "survivor",
      action: "report_submitted",
      metadata: {
        to_status: "Submitted",
        report_type: type,
        method: resolvedMethod,
      },
    });

    const io = getIO();
    if (io) {
      io.to("reviewers:queue").emit("report_queue_updated", {
        action: "submitted",
        report_id: report.report_id,
        urgent: report.urgent,
      });
    }

    res.status(201).json({
      success: true,
      is_anonymous_report: isAnonymousAccount,
      ...(reportRecoveryCode ? { report_recovery_code: reportRecoveryCode } : {}),
      report: sanitizeReportForSurvivor(report),
    });
  } catch {
    if (uploadedKeys.length > 0) {
      await cleanupStoredEvidenceKeys(uploadedKeys);
    }
    res.status(500).json({ message: "Failed to submit report." });
  }
}

// ============================================================================
// MY REPORTS (SURVIVOR ONLY)
// ============================================================================

export async function getMyReports(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const session = await Session.findOne({ safelink_id: safelinkId })
      .select("account_type")
      .lean();
    if ((session?.account_type ?? "anonymous") === "anonymous") {
      res.status(200).json({
        success: true,
        account_type: "anonymous",
        reports: [],
      });
      return;
    }

    const reports = await Report.find({ safelink_id: safelinkId })
      .select(
        "report_id reference_number type method reporter_role status urgent needs_human_review submitted_at unread_for_user last_reviewer_update_at",
      )
      .sort({ submitted_at: -1 })
      .lean();

    res.status(200).json({
      success: true,
      account_type: "confidential",
      reports,
    });
  } catch {
    res.status(500).json({ message: "Failed to load your reports." });
  }
}

export async function getMyReportDetail(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const report = await Report.findOne({
      report_id: reportId,
      safelink_id: safelinkId,
    });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    const conversation = await ReportConversation.findOne({
      report_id: reportId,
      safelink_id: safelinkId,
    });

    res.status(200).json({
      success: true,
      report: sanitizeReportForSurvivor(report),
      conversation: sanitizeReportConversationForClient(conversation),
    });
  } catch {
    res.status(500).json({ message: "Failed to load report details." });
  }
}

export async function sendSurvivorReportMessage(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const reportId = sanitizeText(req.params.reportId, 100);
    const text = sanitizeText(req.body?.text, 5000);
    const replyTo = req.body?.reply_to
      ? sanitizeText(req.body.reply_to, 100)
      : null;

    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    if (!text) {
      res.status(400).json({ message: "Message text is required." });
      return;
    }

    const report = await Report.findOne({
      report_id: reportId,
      safelink_id: safelinkId,
    });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    if (report.status === "Closed") {
      res.status(400).json({ message: "This report is closed and no longer accepts replies." });
      return;
    }

    const newMessage = {
      message_id: randomUUID(),
      sender: "user" as const,
      type: "text" as const,
      message_kind: "message" as const,
      text,
      timestamp: new Date(),
      deleted: false,
      deleted_at: null,
      seen_at: null,
      reply_to: replyTo,
    };

    const convo = await ReportConversation.findOneAndUpdate(
      { report_id: reportId, safelink_id: safelinkId },
      {
        $setOnInsert: {
          report_id: report.report_id,
          reference_number: report.reference_number,
          safelink_id: safelinkId,
          assigned_reviewer_id: report.assigned_reviewer_id,
        },
        $push: { messages: newMessage },
      },
      { new: true, upsert: true },
    );

    report.last_user_reply_at = new Date();
    if (report.status === "Additional Information Requested") {
      report.status = "Under Review";
      report.status_history.push({
        status: "Under Review",
        changed_by_role: "survivor",
        changed_by_id: safelinkId,
        note: "User provided additional information",
        changed_at: new Date(),
      });
    }
    await report.save();

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: safelinkId,
      actor_role: "survivor",
      action: "user_reply_sent",
    });

    const safeMessage = sanitizeMessageForClient(newMessage);
    const io = getIO();
    if (io) {
      io.to(`report:${reportId}`).emit("report_new_message", {
        report_id: reportId,
        message: safeMessage,
        status: report.status,
      });
      if (report.assigned_reviewer_id) {
        io.to(`reviewer:${report.assigned_reviewer_id}`).emit("report_updated", {
          report_id: reportId,
          status: report.status,
        });
      }
    }

    res.status(201).json({
      success: true,
      message: safeMessage,
      report: sanitizeReportForSurvivor(report),
      conversation: sanitizeReportConversationForClient(convo),
    });
  } catch {
    res.status(500).json({ message: "Failed to send message." });
  }
}

export async function uploadSurvivorReportVoiceNote(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  let uploadedKey: string | null = null;
  try {
    const safelinkId = req.auth?.id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const report = await Report.findOne({
      report_id: reportId,
      safelink_id: safelinkId,
    });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.status === "Closed") {
      res.status(400).json({ message: "This report is closed." });
      return;
    }

    const file = (req as Request & { file?: UploadedMulterFile }).file;
    if (!file || !file.buffer || file.size <= 0 || file.size > MAX_AUDIO_BYTES) {
      res.status(400).json({ message: "Valid audio file under 5 MB is required." });
      return;
    }
    const mimeType = normalizeAudioMimeType(file.mimetype);
    if (!mimeType) {
      res.status(400).json({ message: "Unsupported audio format." });
      return;
    }
    const durationMs = Number(req.body?.duration_ms);
    if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > MAX_AUDIO_DURATION_MS) {
      res.status(400).json({ message: "Audio duration must be between 1 ms and 120 seconds." });
      return;
    }

    uploadedKey = await uploadAudioBuffer(file.buffer, {
      mime_type: mimeType,
      duration_ms: Math.round(durationMs),
      size_bytes: file.size,
      conversation_id: reportId,
      sender_role: "user",
    });

    const newMessage = {
      message_id: randomUUID(),
      sender: "user" as const,
      type: "audio" as const,
      message_kind: "message" as const,
      text: "",
      audio: {
        storage_key: uploadedKey,
        duration_ms: Math.round(durationMs),
        mime_type: mimeType,
        size_bytes: file.size,
      },
      timestamp: new Date(),
      deleted: false,
      deleted_at: null,
      seen_at: null,
      reply_to: req.body?.reply_to ? sanitizeText(req.body.reply_to, 100) : null,
    };

    const convo = await ReportConversation.findOneAndUpdate(
      { report_id: reportId, safelink_id: safelinkId },
      { $push: { messages: newMessage } },
      { new: true },
    );
    uploadedKey = null;

    report.last_user_reply_at = new Date();
    if (report.status === "Additional Information Requested") {
      report.status = "Under Review";
      report.status_history.push({
        status: "Under Review",
        changed_by_role: "survivor",
        changed_by_id: safelinkId,
        note: "User provided additional information",
        changed_at: new Date(),
      });
    }
    await report.save();

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: safelinkId,
      actor_role: "survivor",
      action: "user_reply_sent",
    });

    const safeMessage = sanitizeMessageForClient(newMessage);
    const io = getIO();
    if (io) {
      io.to(`report:${reportId}`).emit("report_new_message", {
        report_id: reportId,
        message: safeMessage,
        status: report.status,
      });
      if (report.assigned_reviewer_id) {
        io.to(`reviewer:${report.assigned_reviewer_id}`).emit("report_updated", {
          report_id: reportId,
          status: report.status,
        });
      }
    }

    res.status(201).json({
      success: true,
      message: safeMessage,
      report: sanitizeReportForSurvivor(report),
      conversation: sanitizeReportConversationForClient(convo),
    });
  } catch {
    if (uploadedKey) {
      await deleteAudioFile(uploadedKey).catch(() => {});
    }
    res.status(500).json({ message: "Failed to upload voice note." });
  }
}

export async function markSurvivorReportSeen(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const report = await Report.findOneAndUpdate(
      { report_id: reportId, safelink_id: safelinkId },
      { $set: { unread_for_user: 0 } },
      { new: true },
    );
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    const convo = await ReportConversation.findOne({
      report_id: reportId,
      safelink_id: safelinkId,
    });
    if (convo) {
      const now = new Date();
      let changed = false;
      convo.messages.forEach((m: any) => {
        if (m.sender === "reviewer" && !m.seen_at) {
          m.seen_at = now;
          changed = true;
        }
      });
      if (changed) await convo.save();
    }

    await UserNotification.updateMany(
      { safelink_id: safelinkId, report_id: reportId, read: false },
      { $set: { read: true } },
    );

    res.status(200).json({ success: true });
  } catch {
    res.status(500).json({ message: "Failed to mark report updates as seen." });
  }
}

export async function getSurvivorNotifications(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const [unreadCount, notifications] = await Promise.all([
      UserNotification.countDocuments({ safelink_id: safelinkId, read: false }),
      UserNotification.find({ safelink_id: safelinkId })
        .select("notification_id type read created_at")
        .sort({ created_at: -1 })
        .limit(20)
        .lean(),
    ]);

    res.status(200).json({
      success: true,
      unread_count: unreadCount,
      notifications,
    });
  } catch {
    res.status(500).json({ message: "Failed to load notifications." });
  }
}

export async function markAllNotificationsRead(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    await UserNotification.updateMany(
      { safelink_id: safelinkId, read: false },
      { $set: { read: true } },
    );

    res.status(200).json({ success: true });
  } catch {
    res.status(500).json({ message: "Failed to update notifications." });
  }
}

// ============================================================================
// SHARED EVIDENCE & AUDIO SIGNED URL ENDPOINTS (SURVIVOR OWNER OR ASSIGNED REVIEWER ONLY)
// ============================================================================

async function authorizeReportActor(
  req: AuthenticatedRequest,
  reportId: string,
): Promise<{
  ok: true;
  role: "survivor" | "reviewer";
  actorId: string;
  report: any;
} | { ok: false; status: number; message: string }> {
  const auth = req.auth;
  if (!auth) {
    return { ok: false, status: 401, message: "Authentication required." };
  }

  if (auth.role !== "survivor" && auth.role !== "reviewer") {
    return { ok: false, status: 403, message: "Access denied for this role." };
  }

  const report = await Report.findOne({ report_id: reportId });
  if (!report) {
    return { ok: false, status: 404, message: "Report not found." };
  }

  if (auth.role === "survivor" && report.safelink_id !== auth.id) {
    return { ok: false, status: 403, message: "Access denied." };
  }

  if (auth.role === "reviewer" && report.assigned_reviewer_id !== auth.id) {
    return { ok: false, status: 403, message: "Only the assigned reviewer can access this report." };
  }

  return { ok: true, role: auth.role, actorId: auth.id, report };
}

export async function getReportAttachmentSignedUrl(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const reportId = sanitizeText(req.params.reportId, 100);
    const attachmentId = sanitizeText(req.params.attachmentId, 100);

    const authz = await authorizeReportActor(req, reportId);
    if (!authz.ok) {
      res.status(authz.status).json({ message: authz.message });
      return;
    }

    const attachment = authz.report.attachments.find(
      (a: IReportAttachment) => a.attachment_id === attachmentId,
    );
    if (!attachment) {
      res.status(404).json({ message: "Attachment not found." });
      return;
    }

    const signed = signEvidenceStreamToken({
      scope: "report",
      owner_record_id: reportId,
      attachment_id: attachmentId,
      actor_role: authz.role,
      actor_id: authz.actorId,
    });

    if (authz.role === "reviewer") {
      await recordReportAudit({
        report_id: authz.report.report_id,
        reference_number: authz.report.reference_number,
        actor_id: authz.actorId,
        actor_role: "reviewer",
        action: "evidence_opened",
        metadata: {
          attachment_category: attachment.category,
        },
      });
    }

    res.status(200).json({
      success: true,
      url: buildUrl(
        req,
        `/api/reports/evidence/stream?token=${encodeURIComponent(signed.token)}`,
      ),
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: attachment.mime_type,
      category: attachment.category,
      exif_stripped: Boolean(attachment.exif_stripped),
    });
  } catch {
    res.status(500).json({ message: "Failed to prepare evidence link." });
  }
}

export async function getDraftAttachmentSignedUrl(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    const draftId = sanitizeText(req.params.draftId, 100);
    const attachmentId = sanitizeText(req.params.attachmentId, 100);

    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const draft = await ReportDraft.findOne({
      draft_id: draftId,
      safelink_id: safelinkId,
    });
    if (!draft) {
      res.status(404).json({ message: "Draft not found." });
      return;
    }

    const attachment = draft.attachments.find(
      (a: IReportAttachment) => a.attachment_id === attachmentId,
    );
    if (!attachment) {
      res.status(404).json({ message: "Attachment not found." });
      return;
    }

    const signed = signEvidenceStreamToken({
      scope: "draft",
      owner_record_id: draftId,
      attachment_id: attachmentId,
      actor_role: "survivor",
      actor_id: safelinkId,
    });

    res.status(200).json({
      success: true,
      url: buildUrl(
        req,
        `/api/reports/evidence/stream?token=${encodeURIComponent(signed.token)}`,
      ),
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: attachment.mime_type,
      category: attachment.category,
      exif_stripped: Boolean(attachment.exif_stripped),
    });
  } catch {
    res.status(500).json({ message: "Failed to prepare attachment link." });
  }
}

export async function streamReportEvidence(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const token = typeof req.query.token === "string" ? req.query.token.trim() : "";
    const verified = verifyEvidenceStreamToken(token);
    if (!verified.valid) {
      res.status(verified.expired ? 401 : 403).json({
        success: false,
        message: verified.expired ? "Evidence link expired." : "Forbidden.",
      });
      return;
    }

    const { payload } = verified;
    let attachment: IReportAttachment | undefined;

    if (payload.scope === "report") {
      const report = await Report.findOne({ report_id: payload.owner_record_id });
      if (!report) {
        res.status(404).json({ message: "Evidence not found." });
        return;
      }
      if (
        payload.actor_role === "survivor" &&
        report.safelink_id !== payload.actor_id
      ) {
        res.status(403).json({ message: "Forbidden." });
        return;
      }
      if (
        payload.actor_role === "reviewer" &&
        report.assigned_reviewer_id !== payload.actor_id
      ) {
        res.status(403).json({ message: "Forbidden." });
        return;
      }
      attachment = report.attachments.find(
        (a: IReportAttachment) => a.attachment_id === payload.attachment_id,
      );
    } else {
      if (payload.actor_role !== "survivor") {
        res.status(403).json({ message: "Forbidden." });
        return;
      }
      const draft = await ReportDraft.findOne({
        draft_id: payload.owner_record_id,
        safelink_id: payload.actor_id,
      });
      attachment = draft?.attachments.find(
        (a: IReportAttachment) => a.attachment_id === payload.attachment_id,
      );
    }

    if (!attachment || !attachment.storage_key) {
      res.status(404).json({ message: "Evidence not found." });
      return;
    }

    const meta = await getEvidenceFileMetadata(attachment.storage_key);
    if (!meta) {
      res.status(404).json({ message: "Evidence object not found." });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", attachment.mime_type || meta.mime_type || "application/octet-stream");
    res.setHeader("Content-Length", String(meta.length));
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const disposition =
      attachment.category === "document" && attachment.mime_type !== "application/pdf"
        ? "attachment"
        : "inline";
    res.setHeader("Content-Disposition", disposition);

    openEvidenceDownloadStream(attachment.storage_key).pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(500).json({ message: "Failed to stream evidence." });
    }
  }
}

export async function getReportAudioSignedUrl(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const reportId = sanitizeText(req.params.reportId, 100);
    const messageId = sanitizeText(req.params.messageId, 100);

    const authz = await authorizeReportActor(req, reportId);
    if (!authz.ok) {
      res.status(authz.status).json({ message: authz.message });
      return;
    }

    const convo = await ReportConversation.findOne({ report_id: reportId });
    const msg = convo?.messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );
    if (!msg || msg.type !== "audio" || msg.deleted || !msg.audio?.storage_key) {
      res.status(404).json({ message: "Voice note not available." });
      return;
    }

    const signed = signAudioStreamToken({
      kind: "report",
      conversation_id: reportId,
      message_id: messageId,
      actor_role: authz.role === "survivor" ? "user" : "reviewer",
      actor_id: authz.actorId,
    });

    res.status(200).json({
      success: true,
      url: buildUrl(
        req,
        `/api/reports/${encodeURIComponent(reportId)}/messages/${encodeURIComponent(messageId)}/audio/stream?token=${encodeURIComponent(signed.token)}`,
      ),
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: msg.audio.mime_type,
      duration_ms: msg.audio.duration_ms,
    });
  } catch {
    res.status(500).json({ message: "Failed to prepare audio playback." });
  }
}

export async function streamReportAudio(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const reportId = sanitizeText(req.params.reportId, 100);
    const messageId = sanitizeText(req.params.messageId, 100);
    const token = typeof req.query.token === "string" ? req.query.token.trim() : "";

    const verified = verifyAudioStreamToken(token);
    if (!verified.valid) {
      res.status(verified.expired ? 401 : 403).json({
        success: false,
        message: verified.expired ? "Audio link expired." : "Forbidden.",
      });
      return;
    }

    const { payload } = verified;
    if (
      payload.kind !== "report" ||
      payload.conversation_id !== reportId ||
      payload.message_id !== messageId
    ) {
      res.status(403).json({ message: "Forbidden." });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Audio not available." });
      return;
    }

    if (
      payload.actor_role === "user" &&
      report.safelink_id !== payload.actor_id
    ) {
      res.status(403).json({ message: "Forbidden." });
      return;
    }
    if (
      payload.actor_role === "reviewer" &&
      report.assigned_reviewer_id !== payload.actor_id
    ) {
      res.status(403).json({ message: "Forbidden." });
      return;
    }
    if (payload.actor_role !== "user" && payload.actor_role !== "reviewer") {
      res.status(403).json({ message: "Forbidden." });
      return;
    }

    const convo = await ReportConversation.findOne({ report_id: reportId });
    const msg = convo?.messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );
    if (!msg || msg.type !== "audio" || msg.deleted || !msg.audio?.storage_key) {
      res.status(404).json({ message: "Audio not available." });
      return;
    }

    const meta = await getAudioFileMetadata(msg.audio.storage_key);
    if (!meta) {
      res.status(404).json({ message: "Audio not found." });
      return;
    }

    res.status(200);
    res.setHeader("Content-Type", msg.audio.mime_type || meta.mime_type || "audio/webm");
    res.setHeader("Content-Length", String(meta.length));
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    openAudioDownloadStream(msg.audio.storage_key).pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(500).json({ message: "Failed to stream audio." });
    }
  }
}


// ============================================================================
// CONFIDENTIAL REPORT ADDITIONAL EVIDENCE UPLOAD
// ============================================================================

export async function addSurvivorReportAttachment(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  let uploadedKeys: string[] = [];
  try {
    const safelinkId = req.auth?.id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const report = await Report.findOne({
      report_id: reportId,
      safelink_id: safelinkId,
    });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.status === "Closed") {
      res.status(400).json({ message: "This report is closed and no longer accepts updates." });
      return;
    }

    const files = ((req as Request & { files?: UploadedMulterFile[] }).files ??
      []) as UploadedMulterFile[];
    if (files.length === 0) {
      res.status(400).json({ message: "Please select at least one evidence file to upload." });
      return;
    }
    if (report.attachments.length + files.length > MAX_EVIDENCE_FILES_PER_REPORT) {
      res.status(400).json({ message: "You can attach up to 10 files per report." });
      return;
    }

    const processed = await processUploadedEvidenceFiles(files);
    if (!processed.ok) {
      res.status(400).json({ message: processed.message });
      return;
    }
    uploadedKeys = processed.uploadedKeys;

    const existingBytes = report.attachments.reduce(
      (sum: number, a: IReportAttachment) => sum + (a.size_bytes || 0),
      0,
    );
    const addedBytes = processed.attachments.reduce(
      (sum, a) => sum + (a.size_bytes || 0),
      0,
    );
    if (existingBytes + addedBytes > MAX_EVIDENCE_TOTAL_BYTES) {
      await cleanupStoredEvidenceKeys(uploadedKeys);
      res.status(400).json({
        message: "Total evidence attachments exceed the 25 MB limit per report.",
      });
      return;
    }

    report.attachments.push(...processed.attachments);
    report.last_user_reply_at = new Date();
    if (report.status === "Additional Information Requested") {
      report.status = "Under Review";
      report.status_history.push({
        status: "Under Review",
        changed_by_role: "survivor",
        changed_by_id: safelinkId,
        note: "User provided additional evidence",
        changed_at: new Date(),
      });
    }
    await report.save();
    uploadedKeys = [];

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: safelinkId,
      actor_role: "survivor",
      action: "user_reply_sent",
    });

    const io = getIO();
    if (io) {
      io.to(`report:${reportId}`).emit("report_updated", {
        report_id: reportId,
        status: report.status,
      });
      if (report.assigned_reviewer_id) {
        io.to(`reviewer:${report.assigned_reviewer_id}`).emit("report_updated", {
          report_id: reportId,
          status: report.status,
        });
      }
    }

    res.status(201).json({
      success: true,
      report: sanitizeReportForSurvivor(report),
    });
  } catch {
    if (uploadedKeys.length > 0) {
      await cleanupStoredEvidenceKeys(uploadedKeys);
    }
    res.status(500).json({ message: "Failed to upload evidence." });
  }
}

// ============================================================================
// ANONYMOUS REPORT RETRIEVAL (REFERENCE NUMBER + SECRET RECOVERY CODE)
// ============================================================================

const ANON_REPORT_MAX_FAILED_ATTEMPTS = 5;
const ANON_REPORT_LOCKOUT_MS = 15 * 60 * 1000;
const DUMMY_ANON_REPORT_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8uT8A1w8tI1kD0T6R0wP1hW6yX5k2S";

interface AnonymousReportAccessTokenPayload {
  role: "anonymous_report_accessor";
  report_id: string;
  reference_number: string;
}

function signAnonymousReportAccessToken(
  reportId: string,
  referenceNumber: string,
): string {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT secret is not configured.");
  }
  return jwt.sign(
    {
      role: "anonymous_report_accessor",
      report_id: reportId,
      reference_number: referenceNumber,
    } satisfies AnonymousReportAccessTokenPayload,
    jwtSecret,
    { expiresIn: "30m", algorithm: "HS256" },
  );
}

function verifyAnonymousReportAccessToken(
  req: Request,
  expectedReportId: string,
): { ok: true; payload: AnonymousReportAccessTokenPayload } | { ok: false; status: number; message: string } {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    return { ok: false, status: 500, message: "Server auth configuration error." };
  }
  const authHeader = req.headers.authorization;
  const headerToken =
    typeof authHeader === "string" && authHeader.startsWith("Bearer ")
      ? authHeader.slice(7).trim()
      : typeof req.headers["x-report-access-token"] === "string"
        ? req.headers["x-report-access-token"].trim()
        : "";
  if (!headerToken) {
    return { ok: false, status: 401, message: "Report retrieval verification is required." };
  }

  try {
    const decoded = jwt.verify(headerToken, jwtSecret, {
      algorithms: ["HS256"],
    }) as Partial<AnonymousReportAccessTokenPayload>;
    if (
      decoded.role !== "anonymous_report_accessor" ||
      !decoded.report_id ||
      decoded.report_id !== expectedReportId
    ) {
      return { ok: false, status: 403, message: "Forbidden." };
    }
    return {
      ok: true,
      payload: decoded as AnonymousReportAccessTokenPayload,
    };
  } catch {
    return {
      ok: false,
      status: 401,
      message: "Your report verification session has expired. Please enter your reference number and recovery code again.",
    };
  }
}

export async function retrieveAnonymousReport(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const rawRef = sanitizeText(req.body?.reference_number, 64).toUpperCase();
    const rawCode = sanitizeText(req.body?.recovery_code, 100);

    if (!rawRef || !rawCode) {
      res.status(400).json({
        message: "Both report reference number and secret recovery code are required.",
      });
      return;
    }

    const access = await AnonymousReportAccess.findOne({
      reference_number: rawRef,
    });

    if (!access) {
      await bcrypt.compare(normalizeRecoveryCode(rawCode), DUMMY_ANON_REPORT_HASH);
      res.status(401).json({
        message:
          "Invalid report reference number or secret recovery code. If you lost your recovery code, recovery may not be possible because recovery codes are never stored in plain text.",
      });
      return;
    }

    if (access.lockout_until && access.lockout_until.getTime() > Date.now()) {
      res.status(429).json({
        message: "Too many failed retrieval attempts. Please wait 15 minutes and try again.",
      });
      return;
    }

    const matched = await bcrypt.compare(
      normalizeRecoveryCode(rawCode),
      access.recovery_code_hash,
    );

    if (!matched) {
      access.failed_attempts = (access.failed_attempts ?? 0) + 1;
      if (access.failed_attempts >= ANON_REPORT_MAX_FAILED_ATTEMPTS) {
        access.lockout_until = new Date(Date.now() + ANON_REPORT_LOCKOUT_MS);
        access.failed_attempts = 0;
      }
      await access.save();
      res.status(401).json({
        message:
          "Invalid report reference number or secret recovery code. If you lost your recovery code, recovery may not be possible because recovery codes are never stored in plain text.",
      });
      return;
    }

    access.failed_attempts = 0;
    access.lockout_until = null;
    access.last_accessed_at = new Date();
    await access.save();

    const report = await Report.findOne({
      report_id: access.report_id,
      reference_number: access.reference_number,
    });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    const conversation = await ReportConversation.findOne({
      report_id: report.report_id,
    });

    const accessToken = signAnonymousReportAccessToken(
      report.report_id,
      report.reference_number,
    );

    res.status(200).json({
      success: true,
      access_token: accessToken,
      report: sanitizeAnonymousReportForRetrieval(report),
      conversation: sanitizeAnonymousReportConversationForRetrieval(conversation),
    });
  } catch (error) {
    console.error("Retrieve anonymous report error:", error);
    res.status(500).json({ message: "Failed to retrieve anonymous report." });
  }
}

export async function sendAnonymousReportMessage(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const reportId = sanitizeText(req.params.reportId, 100);
    const authz = verifyAnonymousReportAccessToken(req, reportId);
    if (!authz.ok) {
      res.status(authz.status).json({ message: authz.message });
      return;
    }

    const text = sanitizeText(req.body?.text, 5000);
    const replyTo = req.body?.reply_to ? sanitizeText(req.body.reply_to, 100) : null;
    if (!text) {
      res.status(400).json({ message: "Message text is required." });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.status === "Closed") {
      res.status(400).json({ message: "This report is closed and no longer accepts replies." });
      return;
    }

    const newMessage = {
      message_id: randomUUID(),
      sender: "user" as const,
      type: "text" as const,
      message_kind: "message" as const,
      text,
      timestamp: new Date(),
      deleted: false,
      deleted_at: null,
      seen_at: null,
      reply_to: replyTo,
    };

    const convo = await ReportConversation.findOneAndUpdate(
      { report_id: reportId },
      {
        $setOnInsert: {
          report_id: report.report_id,
          reference_number: report.reference_number,
          safelink_id: report.safelink_id,
          assigned_reviewer_id: report.assigned_reviewer_id,
        },
        $push: { messages: newMessage },
      },
      { new: true, upsert: true },
    );

    report.last_user_reply_at = new Date();
    if (report.status === "Additional Information Requested") {
      report.status = "Under Review";
      report.status_history.push({
        status: "Under Review",
        changed_by_role: "survivor",
        changed_by_id: "ANONYMOUS",
        note: "Reporter provided additional information",
        changed_at: new Date(),
      });
    }
    await report.save();

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: "ANONYMOUS",
      actor_role: "survivor",
      action: "user_reply_sent",
    });

    const safeMessage = sanitizeMessageForClient(newMessage);
    const io = getIO();
    if (io) {
      io.to(`report:${reportId}`).emit("report_new_message", {
        report_id: reportId,
        message: safeMessage,
        status: report.status,
      });
      if (report.assigned_reviewer_id) {
        io.to(`reviewer:${report.assigned_reviewer_id}`).emit("report_updated", {
          report_id: reportId,
          status: report.status,
        });
      }
    }

    res.status(201).json({
      success: true,
      message: safeMessage,
      report: sanitizeAnonymousReportForRetrieval(report),
      conversation: sanitizeAnonymousReportConversationForRetrieval(convo),
    });
  } catch {
    res.status(500).json({ message: "Failed to send message." });
  }
}

export async function addAnonymousReportAttachment(
  req: Request,
  res: Response,
): Promise<void> {
  let uploadedKeys: string[] = [];
  try {
    const reportId = sanitizeText(req.params.reportId, 100);
    const authz = verifyAnonymousReportAccessToken(req, reportId);
    if (!authz.ok) {
      res.status(authz.status).json({ message: authz.message });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.status === "Closed") {
      res.status(400).json({ message: "This report is closed and no longer accepts updates." });
      return;
    }

    const files = ((req as Request & { files?: UploadedMulterFile[] }).files ??
      []) as UploadedMulterFile[];
    if (files.length === 0) {
      res.status(400).json({ message: "Please select at least one evidence file to upload." });
      return;
    }
    if (report.attachments.length + files.length > MAX_EVIDENCE_FILES_PER_REPORT) {
      res.status(400).json({ message: "You can attach up to 10 files per report." });
      return;
    }

    const processed = await processUploadedEvidenceFiles(files);
    if (!processed.ok) {
      res.status(400).json({ message: processed.message });
      return;
    }
    uploadedKeys = processed.uploadedKeys;

    const existingBytes = report.attachments.reduce(
      (sum: number, a: IReportAttachment) => sum + (a.size_bytes || 0),
      0,
    );
    const addedBytes = processed.attachments.reduce(
      (sum, a) => sum + (a.size_bytes || 0),
      0,
    );
    if (existingBytes + addedBytes > MAX_EVIDENCE_TOTAL_BYTES) {
      await cleanupStoredEvidenceKeys(uploadedKeys);
      res.status(400).json({
        message: "Total evidence attachments exceed the 25 MB limit per report.",
      });
      return;
    }

    report.attachments.push(...processed.attachments);
    report.last_user_reply_at = new Date();
    if (report.status === "Additional Information Requested") {
      report.status = "Under Review";
      report.status_history.push({
        status: "Under Review",
        changed_by_role: "survivor",
        changed_by_id: "ANONYMOUS",
        note: "Reporter provided additional evidence",
        changed_at: new Date(),
      });
    }
    await report.save();
    uploadedKeys = [];

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: "ANONYMOUS",
      actor_role: "survivor",
      action: "user_reply_sent",
    });

    const io = getIO();
    if (io) {
      io.to(`report:${reportId}`).emit("report_updated", {
        report_id: reportId,
        status: report.status,
      });
      if (report.assigned_reviewer_id) {
        io.to(`reviewer:${report.assigned_reviewer_id}`).emit("report_updated", {
          report_id: reportId,
          status: report.status,
        });
      }
    }

    res.status(201).json({
      success: true,
      report: sanitizeAnonymousReportForRetrieval(report),
    });
  } catch {
    if (uploadedKeys.length > 0) {
      await cleanupStoredEvidenceKeys(uploadedKeys);
    }
    res.status(500).json({ message: "Failed to upload evidence." });
  }
}

export async function getAnonymousReportAttachmentSignedUrl(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const reportId = sanitizeText(req.params.reportId, 100);
    const attachmentId = sanitizeText(req.params.attachmentId, 100);
    const authz = verifyAnonymousReportAccessToken(req, reportId);
    if (!authz.ok) {
      res.status(authz.status).json({ message: authz.message });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    const attachment = report.attachments.find(
      (a: IReportAttachment) => a.attachment_id === attachmentId,
    );
    if (!attachment) {
      res.status(404).json({ message: "Attachment not found." });
      return;
    }

    const signed = signEvidenceStreamToken({
      scope: "report",
      owner_record_id: reportId,
      attachment_id: attachmentId,
      actor_role: "survivor",
      actor_id: report.safelink_id,
    });

    res.status(200).json({
      success: true,
      url: buildUrl(
        req,
        `/api/reports/evidence/stream?token=${encodeURIComponent(signed.token)}`,
      ),
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: attachment.mime_type,
      category: attachment.category,
      exif_stripped: Boolean(attachment.exif_stripped),
    });
  } catch {
    res.status(500).json({ message: "Failed to prepare evidence link." });
  }
}

export async function getAnonymousReportAudioSignedUrl(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const reportId = sanitizeText(req.params.reportId, 100);
    const messageId = sanitizeText(req.params.messageId, 100);
    const authz = verifyAnonymousReportAccessToken(req, reportId);
    if (!authz.ok) {
      res.status(authz.status).json({ message: authz.message });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    const convo = await ReportConversation.findOne({ report_id: reportId });
    const msg = convo?.messages.find(
      (m: { message_id: string }) => m.message_id === messageId,
    );
    if (!msg || msg.type !== "audio" || msg.deleted || !msg.audio?.storage_key) {
      res.status(404).json({ message: "Voice note not available." });
      return;
    }

    const signed = signAudioStreamToken({
      kind: "report",
      conversation_id: reportId,
      message_id: messageId,
      actor_role: "user",
      actor_id: report.safelink_id,
    });

    res.status(200).json({
      success: true,
      url: buildUrl(
        req,
        `/api/reports/${encodeURIComponent(reportId)}/messages/${encodeURIComponent(messageId)}/audio/stream?token=${encodeURIComponent(signed.token)}`,
      ),
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: msg.audio.mime_type,
      duration_ms: msg.audio.duration_ms,
    });
  } catch {
    res.status(500).json({ message: "Failed to prepare audio playback." });
  }
}
