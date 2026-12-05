import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "crypto";
import { Reviewer } from "../models/Reviewer";
import { Report, type ReportStatus } from "../models/Report";
import { ReportAuditLog } from "../models/ReportAuditLog";
import {
  ReportConversation,
  type ReportMessageKind,
} from "../models/ReportConversation";
import { ReviewerRequest } from "../middleware/reviewerAuthMiddleware";
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_DURATION_MS,
  deleteAudioFile,
  normalizeAudioMimeType,
  sanitizeMessageForClient,
  uploadAudioBuffer,
} from "../services/audioStorageService";
import { sendProfessionalCredentials } from "../services/emailService";
import { recordReportAudit } from "../services/reportAuditService";
import { notifySurvivorOfReportUpdate } from "../services/reportNotificationService";
import {
  sanitizeReportConversationForClient,
  sanitizeReportForReviewer,
  sanitizeText,
} from "../services/reportSanitizer";
import { getIO } from "../socket/ioInstance";
import { createWithUniqueId, isDuplicateKeyError } from "../utils/idGenerator";

function generateTemporaryPassword(): string {
  return randomBytes(9).toString("base64url").slice(0, 12);
}

export async function createReviewer(req: Request, res: Response): Promise<void> {
  try {
    const {
      name,
      email,
      gender,
      phone_number,
      location,
      working_hours,
      active,
    } = req.body ?? {};

    if (typeof name !== "string" || !name.trim()) {
      res.status(400).json({ message: "Reviewer name is required." });
      return;
    }
    if (typeof email !== "string" || !email.trim()) {
      res.status(400).json({ message: "Reviewer email is required." });
      return;
    }

    if (gender !== undefined && gender !== "male" && gender !== "female") {
      res.status(400).json({ message: "Valid reviewer gender is required." });
      return;
    }

    if (
      working_hours !== undefined &&
      (typeof working_hours !== "object" ||
        !working_hours?.start ||
        !working_hours?.end ||
        working_hours.start >= working_hours.end)
    ) {
      res.status(400).json({ message: "Valid working hours are required." });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingReviewer = await Reviewer.findOne({ email: normalizedEmail })
      .select("_id")
      .lean();
    if (existingReviewer) {
      res.status(409).json({
        message: "A reviewer with this email already exists.",
      });
      return;
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    const reviewer = await createWithUniqueId(
      "REV",
      async (reviewer_id) =>
        Reviewer.create({
          reviewer_id,
          name: name.trim(),
          email: normalizedEmail,
          gender: gender ?? "female",
          phone_number:
            typeof phone_number === "string" ? phone_number.trim() : "",
          location: typeof location === "string" ? location.trim() : "",
          working_hours: {
            start: working_hours?.start || "09:00",
            end: working_hours?.end || "17:00",
          },
          active: active !== undefined ? Boolean(active) : true,
          passwordHash,
          mustChangePassword: true,
          token_version: 0,
        }),
      "reviewer_id",
    );

    try {
      await sendProfessionalCredentials(
        reviewer.email,
        reviewer.name,
        reviewer.reviewer_id,
        "Reviewer",
        temporaryPassword,
      );
    } catch (emailError) {
      console.error("Send reviewer credentials email error:", emailError);
      await Reviewer.deleteOne({ _id: reviewer._id });
      res.status(500).json({
        message:
          "Reviewer account could not be created because the credentials email could not be sent.",
      });
      return;
    }

    res.status(201).json({
      message: "Reviewer account created successfully.",
      reviewer: {
        id: reviewer._id,
        reviewer_id: reviewer.reviewer_id,
        name: reviewer.name,
        email: reviewer.email,
        gender: reviewer.gender,
        phone_number: reviewer.phone_number,
        location: reviewer.location,
        working_hours: reviewer.working_hours,
        active: reviewer.active,
        mustChangePassword: reviewer.mustChangePassword,
      },
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "A reviewer with this email already exists.",
      });
      return;
    }
    console.error("Create reviewer error:", error);
    res.status(500).json({ message: "Failed to create reviewer account." });
  }
}

export async function getAllReviewers(_req: Request, res: Response): Promise<void> {
  try {
    const reviewers = await Reviewer.find()
      .select(
        "reviewer_id name email gender phone_number location working_hours active mustChangePassword createdAt",
      )
      .sort({ createdAt: -1 })
      .lean();
    res.status(200).json({ reviewers });
  } catch (error) {
    console.error("Get reviewers error:", error);
    res.status(500).json({ message: "Failed to retrieve reviewers." });
  }
}

export async function updateReviewer(req: Request, res: Response): Promise<void> {
  try {
    const { reviewer_id } = req.params;
    if (typeof reviewer_id !== "string" || !reviewer_id.trim()) {
      res.status(400).json({ message: "Reviewer ID is required." });
      return;
    }

    const {
      name,
      email,
      gender,
      phone_number,
      location,
      working_hours,
      active,
    } = req.body ?? {};

    const reviewer = await Reviewer.findOne({
      reviewer_id: reviewer_id.trim(),
    });
    if (!reviewer) {
      res.status(404).json({ message: "Reviewer not found." });
      return;
    }

    if (typeof name === "string" && name.trim()) {
      reviewer.name = name.trim();
    }
    if (typeof email === "string" && email.trim()) {
      reviewer.email = email.trim().toLowerCase();
    }
    if (gender === "male" || gender === "female") {
      reviewer.gender = gender;
    }
    if (typeof phone_number === "string") {
      reviewer.phone_number = phone_number.trim();
    }
    if (typeof location === "string") {
      reviewer.location = location.trim();
    }
    if (working_hours && typeof working_hours === "object") {
      reviewer.working_hours = {
        start: working_hours.start || reviewer.working_hours?.start || "09:00",
        end: working_hours.end || reviewer.working_hours?.end || "17:00",
      };
    }
    if (typeof active === "boolean") {
      if (reviewer.active && !active) {
        reviewer.token_version = (reviewer.token_version ?? 0) + 1;
      }
      reviewer.active = active;
    }

    await reviewer.save();

    res.status(200).json({
      message: "Reviewer updated successfully.",
      reviewer: {
        reviewer_id: reviewer.reviewer_id,
        name: reviewer.name,
        email: reviewer.email,
        gender: reviewer.gender,
        phone_number: reviewer.phone_number,
        location: reviewer.location,
        working_hours: reviewer.working_hours,
        active: reviewer.active,
        mustChangePassword: reviewer.mustChangePassword,
      },
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "A reviewer with this email already exists.",
      });
      return;
    }
    console.error("Update reviewer error:", error);
    res.status(500).json({ message: "Failed to update reviewer." });
  }
}

export async function toggleReviewerActive(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { reviewer_id } = req.params;
    const { active } = req.body ?? {};
    if (typeof reviewer_id !== "string" || typeof active !== "boolean") {
      res.status(400).json({ message: "Valid reviewer_id and active flag required." });
      return;
    }

    const reviewer = await Reviewer.findOneAndUpdate(
      { reviewer_id: reviewer_id.trim() },
      { $set: { active }, ...(active ? {} : { $inc: { token_version: 1 } }) },
      { new: true },
    ).select("reviewer_id name email active mustChangePassword");

    if (!reviewer) {
      res.status(404).json({ message: "Reviewer not found." });
      return;
    }

    res.status(200).json({
      message: `Reviewer ${active ? "activated" : "deactivated"} successfully.`,
      reviewer,
    });
  } catch (error) {
    console.error("Toggle reviewer error:", error);
    res.status(500).json({ message: "Failed to update reviewer status." });
  }
}

export async function deleteReviewer(req: Request, res: Response): Promise<void> {
  try {
    const { reviewer_id } = req.params;
    if (typeof reviewer_id !== "string") {
      res.status(400).json({ message: "Reviewer ID is required." });
      return;
    }

    const result = await Reviewer.deleteOne({ reviewer_id: reviewer_id.trim() });
    if (result.deletedCount === 0) {
      res.status(404).json({ message: "Reviewer not found." });
      return;
    }

    res.status(200).json({ message: "Reviewer deleted successfully." });
  } catch (error) {
    console.error("Delete reviewer error:", error);
    res.status(500).json({ message: "Failed to delete reviewer." });
  }
}

export async function getReviewerDashboard(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }

    const reviewer = await Reviewer.findOne({ reviewer_id: reviewerId })
      .select("reviewer_id name email active mustChangePassword")
      .lean();

    if (!reviewer) {
      res.status(404).json({ message: "Reviewer account not found." });
      return;
    }

    res.status(200).json({
      message: "Reviewer workspace ready.",
      reviewer,
    });
  } catch (error) {
    console.error("Get reviewer dashboard error:", error);
    res.status(500).json({ message: "Failed to load reviewer workspace." });
  }
}

const REVIEWER_ALLOWED_STATUSES: readonly ReportStatus[] = [
  "Received",
  "Under Review",
  "Additional Information Requested",
  "Referred",
  "Closed",
] as const;

const VALID_MESSAGE_KINDS: readonly ReportMessageKind[] = [
  "message",
  "clarification_request",
  "guidance",
  "next_action",
] as const;

/**
 * Unclaimed queue list: strictly returns ONLY queue metadata
 * (reference_number, submitted_at, urgent, type, method, reporter_role, status, needs_human_review).
 * Never returns report content, attachments, screening answers, or safelink_id before claiming.
 */
export async function getReviewerQueue(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }

    const queue = await Report.find({ assigned_reviewer_id: null })
      .select(
        "report_id reference_number submitted_at urgent type method reporter_role reporter_role_other status needs_human_review",
      )
      .sort({ urgent: -1, submitted_at: 1 })
      .lean();

    res.status(200).json({ success: true, queue });
  } catch {
    res.status(500).json({ message: "Failed to load incoming report queue." });
  }
}

export async function getAssignedReports(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }

    const reports = await Report.find({ assigned_reviewer_id: reviewerId })
      .select(
        "report_id reference_number safelink_id submitted_at claimed_at urgent type method reporter_role reporter_role_other status needs_human_review last_reviewer_update_at last_user_reply_at",
      )
      .sort({ urgent: -1, submitted_at: -1 })
      .lean();

    res.status(200).json({ success: true, reports });
  } catch {
    res.status(500).json({ message: "Failed to load assigned reports." });
  }
}

export async function claimReport(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }

    const now = new Date();
    const claimed = await Report.findOneAndUpdate(
      { report_id: reportId, assigned_reviewer_id: null },
      {
        $set: {
          assigned_reviewer_id: reviewerId,
          claimed_at: now,
          status: "Received",
          last_reviewer_update_at: now,
        },
        $inc: { unread_for_user: 1 },
        $push: {
          status_history: {
            status: "Received",
            changed_by_role: "reviewer",
            changed_by_id: reviewerId,
            note: "Report received by reviewer",
            changed_at: now,
          },
        },
      },
      { new: true },
    );

    if (!claimed) {
      const existing = await Report.findOne({ report_id: reportId })
        .select("assigned_reviewer_id")
        .lean();
      if (!existing) {
        res.status(404).json({ message: "Report not found." });
        return;
      }
      res.status(409).json({
        message: "This report has already been claimed by another reviewer.",
      });
      return;
    }

    await ReportConversation.updateOne(
      { report_id: reportId },
      { $set: { assigned_reviewer_id: reviewerId } },
    );

    await recordReportAudit({
      report_id: claimed.report_id,
      reference_number: claimed.reference_number,
      actor_id: reviewerId,
      actor_role: "reviewer",
      action: "report_claimed",
      metadata: {
        from_status: "Submitted",
        to_status: "Received",
      },
    });

    await notifySurvivorOfReportUpdate({
      safelink_id: claimed.safelink_id,
      report_id: claimed.report_id,
    });

    const io = getIO();
    if (io) {
      io.to("reviewers:queue").emit("report_queue_updated", {
        action: "claimed",
        report_id: claimed.report_id,
      });
      io.to(`report:${claimed.report_id}`).emit("report_updated", {
        report_id: claimed.report_id,
        status: claimed.status,
      });
    }

    res.status(200).json({
      success: true,
      report: sanitizeReportForReviewer(claimed),
    });
  } catch {
    res.status(500).json({ message: "Failed to claim report." });
  }
}

export async function getAssignedReportDetail(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }

    if (report.assigned_reviewer_id !== reviewerId) {
      res.status(403).json({
        message: "Only the assigned reviewer may access this report.",
      });
      return;
    }

    const [conversation, auditLogs] = await Promise.all([
      ReportConversation.findOne({ report_id: reportId }),
      ReportAuditLog.find({ report_id: reportId })
        .sort({ created_at: -1 })
        .limit(100)
        .lean(),
    ]);

    res.status(200).json({
      success: true,
      report: sanitizeReportForReviewer(report),
      conversation: sanitizeReportConversationForClient(conversation),
      audit_logs: auditLogs,
    });
  } catch {
    res.status(500).json({ message: "Failed to load report details." });
  }
}

export async function updateReportStatus(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.assigned_reviewer_id !== reviewerId) {
      res.status(403).json({ message: "Access denied." });
      return;
    }

    const nextStatus = req.body?.status;
    if (
      typeof nextStatus !== "string" ||
      !(REVIEWER_ALLOWED_STATUSES as readonly string[]).includes(nextStatus)
    ) {
      res.status(400).json({ message: "Invalid report status." });
      return;
    }

    const note = sanitizeText(req.body?.note, 1000);
    const serviceName = sanitizeText(req.body?.referral_service_name, 200);
    const referralNotes = sanitizeText(req.body?.referral_notes, 1000);

    if (nextStatus === "Referred" && !serviceName) {
      res.status(400).json({
        message: "Please specify the service name when referring a report.",
      });
      return;
    }

    const previousStatus = report.status;
    const now = new Date();
    report.status = nextStatus as ReportStatus;
    report.last_reviewer_update_at = now;
    report.unread_for_user = (report.unread_for_user || 0) + 1;

    if (nextStatus === "Referred") {
      report.referral_info = {
        service_name: serviceName,
        notes: referralNotes,
        referred_at: now,
      };
    }

    report.status_history.push({
      status: nextStatus as ReportStatus,
      changed_by_role: "reviewer",
      changed_by_id: reviewerId,
      note,
      changed_at: now,
    });

    await report.save();

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: reviewerId,
      actor_role: "reviewer",
      action: "status_changed",
      metadata: {
        from_status: previousStatus,
        to_status: nextStatus,
      },
    });

    if (nextStatus === "Referred") {
      await recordReportAudit({
        report_id: report.report_id,
        reference_number: report.reference_number,
        actor_id: reviewerId,
        actor_role: "reviewer",
        action: "referral_made",
        metadata: { to_status: "Referred" },
      });
    } else if (nextStatus === "Additional Information Requested") {
      await recordReportAudit({
        report_id: report.report_id,
        reference_number: report.reference_number,
        actor_id: reviewerId,
        actor_role: "reviewer",
        action: "information_requested",
        metadata: { to_status: "Additional Information Requested" },
      });
    }

    await notifySurvivorOfReportUpdate({
      safelink_id: report.safelink_id,
      report_id: report.report_id,
    });

    const io = getIO();
    if (io) {
      io.to(`report:${report.report_id}`).emit("report_updated", {
        report_id: report.report_id,
        status: report.status,
      });
    }

    res.status(200).json({
      success: true,
      report: sanitizeReportForReviewer(report),
    });
  } catch {
    res.status(500).json({ message: "Failed to update report status." });
  }
}

export async function sendReviewerReportMessage(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    const reportId = sanitizeText(req.params.reportId, 100);
    const text = sanitizeText(req.body?.text, 5000);
    const rawKind = req.body?.message_kind ?? "message";
    const replyTo = req.body?.reply_to
      ? sanitizeText(req.body.reply_to, 100)
      : null;

    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }
    if (!text) {
      res.status(400).json({ message: "Message text is required." });
      return;
    }
    if (
      typeof rawKind !== "string" ||
      !(VALID_MESSAGE_KINDS as readonly string[]).includes(rawKind)
    ) {
      res.status(400).json({ message: "Invalid message type." });
      return;
    }
    const messageKind = rawKind as ReportMessageKind;

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.assigned_reviewer_id !== reviewerId) {
      res.status(403).json({ message: "Access denied." });
      return;
    }

    const now = new Date();
    const newMessage = {
      message_id: randomUUID(),
      sender: "reviewer" as const,
      type: "text" as const,
      message_kind: messageKind,
      text,
      timestamp: now,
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
          assigned_reviewer_id: reviewerId,
        },
        $push: { messages: newMessage },
      },
      { new: true, upsert: true },
    );

    const prevStatus = report.status;
    report.last_reviewer_update_at = now;
    report.unread_for_user = (report.unread_for_user || 0) + 1;

    if (
      messageKind === "clarification_request" &&
      report.status !== "Closed" &&
      report.status !== "Additional Information Requested"
    ) {
      report.status = "Additional Information Requested";
      report.status_history.push({
        status: "Additional Information Requested",
        changed_by_role: "reviewer",
        changed_by_id: reviewerId,
        note: "Clarification requested from reporter",
        changed_at: now,
      });
    } else if (report.status === "Received") {
      report.status = "Under Review";
      report.status_history.push({
        status: "Under Review",
        changed_by_role: "reviewer",
        changed_by_id: reviewerId,
        note: "Reviewer responded",
        changed_at: now,
      });
    }

    await report.save();

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: reviewerId,
      actor_role: "reviewer",
      action:
        messageKind === "clarification_request"
          ? "information_requested"
          : "reviewer_message_sent",
      metadata: {
        message_kind: messageKind,
        from_status: prevStatus,
        to_status: report.status,
      },
    });

    await notifySurvivorOfReportUpdate({
      safelink_id: report.safelink_id,
      report_id: report.report_id,
    });

    const safeMessage = sanitizeMessageForClient(newMessage);
    const io = getIO();
    if (io) {
      io.to(`report:${reportId}`).emit("report_new_message", {
        report_id: reportId,
        message: safeMessage,
        status: report.status,
      });
    }

    res.status(201).json({
      success: true,
      message: safeMessage,
      report: sanitizeReportForReviewer(report),
      conversation: sanitizeReportConversationForClient(convo),
    });
  } catch {
    res.status(500).json({ message: "Failed to send response." });
  }
}

export async function uploadReviewerReportVoiceNote(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  let uploadedKey: string | null = null;
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    const reportId = sanitizeText(req.params.reportId, 100);
    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.assigned_reviewer_id !== reviewerId) {
      res.status(403).json({ message: "Access denied." });
      return;
    }

    const file = (req as Request & { file?: { buffer: Buffer; mimetype: string; size: number } }).file;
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
      sender_role: "reviewer",
    });

    const now = new Date();
    const newMessage = {
      message_id: randomUUID(),
      sender: "reviewer" as const,
      type: "audio" as const,
      message_kind: "message" as const,
      text: "",
      audio: {
        storage_key: uploadedKey,
        duration_ms: Math.round(durationMs),
        mime_type: mimeType,
        size_bytes: file.size,
      },
      timestamp: now,
      deleted: false,
      deleted_at: null,
      seen_at: null,
      reply_to: req.body?.reply_to ? sanitizeText(req.body.reply_to, 100) : null,
    };

    const convo = await ReportConversation.findOneAndUpdate(
      { report_id: reportId },
      { $push: { messages: newMessage } },
      { new: true },
    );
    uploadedKey = null;

    report.last_reviewer_update_at = now;
    report.unread_for_user = (report.unread_for_user || 0) + 1;
    await report.save();

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: reviewerId,
      actor_role: "reviewer",
      action: "reviewer_message_sent",
      metadata: { message_kind: "message" },
    });

    await notifySurvivorOfReportUpdate({
      safelink_id: report.safelink_id,
      report_id: report.report_id,
    });

    const safeMessage = sanitizeMessageForClient(newMessage);
    const io = getIO();
    if (io) {
      io.to(`report:${reportId}`).emit("report_new_message", {
        report_id: reportId,
        message: safeMessage,
        status: report.status,
      });
    }

    res.status(201).json({
      success: true,
      message: safeMessage,
      report: sanitizeReportForReviewer(report),
      conversation: sanitizeReportConversationForClient(convo),
    });
  } catch {
    if (uploadedKey) {
      await deleteAudioFile(uploadedKey).catch(() => {});
    }
    res.status(500).json({ message: "Failed to upload voice note." });
  }
}

/**
 * Internal reviewer action note — NEVER exposed to survivors.
 */
export async function recordReviewerInternalAction(
  req: ReviewerRequest,
  res: Response,
): Promise<void> {
  try {
    const reviewerId = req.reviewer?.reviewer_id;
    const reportId = sanitizeText(req.params.reportId, 100);
    const note = sanitizeText(req.body?.note, 3000);

    if (!reviewerId) {
      res.status(401).json({ message: "Reviewer authentication required." });
      return;
    }
    if (!note) {
      res.status(400).json({ message: "Action note is required." });
      return;
    }

    const report = await Report.findOne({ report_id: reportId });
    if (!report) {
      res.status(404).json({ message: "Report not found." });
      return;
    }
    if (report.assigned_reviewer_id !== reviewerId) {
      res.status(403).json({ message: "Access denied." });
      return;
    }

    report.internal_actions.push({
      action_id: randomUUID(),
      reviewer_id: reviewerId,
      note,
      created_at: new Date(),
    });
    await report.save();

    await recordReportAudit({
      report_id: report.report_id,
      reference_number: report.reference_number,
      actor_id: reviewerId,
      actor_role: "reviewer",
      action: "action_recorded",
    });

    res.status(201).json({
      success: true,
      report: sanitizeReportForReviewer(report),
    });
  } catch {
    res.status(500).json({ message: "Failed to record internal action." });
  }
}
