import { randomBytes, randomUUID } from "crypto";
import { Request, Response } from "express";
import mongoose from "mongoose";

import { AdminRequest } from "../middleware/adminAuthMiddleware";
import { ConversationRequest } from "../middleware/conversationAuthMiddleware";
import Advisor from "../models/Advisor";
import {
  CHAT_REPORT_ADMIN_ACTIONS,
  CHAT_REPORT_CATEGORIES,
  CHAT_REPORT_STATUSES,
  ChatReport,
  ChatReportAdminAction,
  ChatReportCategory,
  ChatReportParticipantRole,
  ChatReportStatus,
  IChatReport,
} from "../models/ChatReport";
import Conversation from "../models/Conversation";
import {
  sanitizeConversationForClient,
  sanitizeMessageForClient,
} from "../services/audioStorageService";
import { getIO } from "../socket/ioInstance";

function sanitizeReportText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLength);
}

function generateChatReportId(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `CR-${stamp}-${suffix}`;
}

function isValidCategory(value: unknown): value is ChatReportCategory {
  return (
    typeof value === "string" &&
    (CHAT_REPORT_CATEGORIES as readonly string[]).includes(value)
  );
}

function isValidStatus(value: unknown): value is ChatReportStatus {
  return (
    typeof value === "string" &&
    (CHAT_REPORT_STATUSES as readonly string[]).includes(value)
  );
}

function isValidAdminAction(value: unknown): value is ChatReportAdminAction {
  return (
    typeof value === "string" &&
    (CHAT_REPORT_ADMIN_ACTIONS as readonly string[]).includes(value)
  );
}

type AdvisorLookup = Map<
  string,
  { advisor_id: string; name: string; email?: string; type?: string; active?: boolean }
>;

async function loadAdvisorMap(ids: string[]): Promise<AdvisorLookup> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  const map: AdvisorLookup = new Map();
  if (uniqueIds.length === 0) return map;

  const advisors = await Advisor.find({ advisor_id: { $in: uniqueIds } })
    .select("advisor_id name email type active")
    .lean();

  for (const adv of advisors) {
    map.set(adv.advisor_id, {
      advisor_id: adv.advisor_id,
      name: adv.name,
      email: adv.email,
      type: adv.type,
      active: adv.active,
    });
  }
  return map;
}

function buildParticipantSummary(
  role: ChatReportParticipantRole,
  id: string,
  advisorMap: AdvisorLookup,
) {
  if (role === "advisor") {
    const advisor = advisorMap.get(id);
    return {
      id,
      role: "advisor" as const,
      display_name: advisor?.name ? `${advisor.name} (${id})` : id,
      advisor_name: advisor?.name || null,
      advisor_email: advisor?.email || null,
      advisor_type: advisor?.type || null,
      advisor_active: advisor?.active ?? null,
      privacy_protected: false,
    };
  }

  // Confidential survivor information is never exposed to admins;
  // only the pseudonymous SafeLink session identifier is shown.
  return {
    id,
    role: "user" as const,
    display_name: `User (${id})`,
    advisor_name: null,
    advisor_email: null,
    advisor_type: null,
    advisor_active: null,
    privacy_protected: true,
  };
}

function serializeAdminReportSummary(
  report: IChatReport | Record<string, any>,
  advisorMap: AdvisorLookup,
) {
  const reporter = buildParticipantSummary(
    report.reporter_role,
    report.reporter_id,
    advisorMap,
  );
  const reported = buildParticipantSummary(
    report.reported_user_role,
    report.reported_user_id,
    advisorMap,
  );

  return {
    _id: String(report._id),
    report_id: report.report_id,
    reporter_id: report.reporter_id,
    reporter_role: report.reporter_role,
    reporter,
    reported_user_id: report.reported_user_id,
    reported_user_role: report.reported_user_role,
    reported_person: reported,
    conversation_id: report.conversation_id,
    message_id: report.message_id ?? null,
    report_category: report.report_category,
    report_description: report.report_description,
    evidence: report.evidence ?? { note: "", message_snapshots: [] },
    status: report.status,
    admin_notes: report.admin_notes ?? "",
    assigned_admin_id: report.assigned_admin_id ?? null,
    blocked_by_advisor: Boolean(report.blocked_by_advisor),
    administrative_action: report.administrative_action ?? "none",
    action_history: Array.isArray(report.action_history)
      ? report.action_history
      : [],
    created_at: report.created_at,
    updated_at: report.updated_at,
  };
}

async function findReportByAnyId(reportId: string): Promise<IChatReport | null> {
  const trimmed = reportId.trim();
  if (!trimmed) return null;

  const byPublicId = await ChatReport.findOne({ report_id: trimmed });
  if (byPublicId) return byPublicId;

  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    return ChatReport.findById(trimmed);
  }
  return null;
}

// POST /api/chat-reports
export const submitChatReport = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const convReq = req as ConversationRequest;
    const actor = convReq.conversationActor;
    if (!actor || (actor.role !== "user" && actor.role !== "advisor")) {
      res.status(401).json({
        success: false,
        message: "Authenticated user or advisor session required.",
      });
      return;
    }

    const {
      conversation_id: rawConversationId,
      message_id: rawMessageId,
      report_category: rawCategory,
      report_description: rawDescription,
      evidence_note: rawEvidenceNote,
      block_user: rawBlockUser,
    } = (req.body ?? {}) as Record<string, unknown>;

    const shouldBlockUser = actor.role === "advisor" && rawBlockUser === true;

    const conversationId =
      typeof rawConversationId === "string" ? rawConversationId.trim() : "";
    if (!conversationId) {
      res.status(400).json({
        success: false,
        message: "Conversation ID is required.",
      });
      return;
    }

    if (!isValidCategory(rawCategory)) {
      res.status(400).json({
        success: false,
        message: "Please select a valid report category.",
      });
      return;
    }

    const description = sanitizeReportText(rawDescription, 2000);
    if (description.length < 10) {
      res.status(400).json({
        success: false,
        message:
          rawCategory === "Other"
            ? "Please explain the issue (at least 10 characters) when selecting Other."
            : "Please provide a clear description (at least 10 characters).",
      });
      return;
    }

    const evidenceNote = sanitizeReportText(rawEvidenceNote, 1000);
    const messageId =
      typeof rawMessageId === "string" && rawMessageId.trim()
        ? rawMessageId.trim()
        : null;

    const conversation = await Conversation.findOne({
      conversation_id: conversationId,
    });

    if (!conversation) {
      res.status(404).json({
        success: false,
        message: "Conversation not found.",
      });
      return;
    }

    const isParticipant =
      actor.role === "user"
        ? conversation.session_id === actor.safelink_id
        : conversation.advisor_id === actor.advisor_id;

    if (!isParticipant) {
      res.status(403).json({
        success: false,
        message:
          "You can only report participants from conversations you belong to.",
      });
      return;
    }

    const reporterId =
      actor.role === "user" ? actor.safelink_id : actor.advisor_id;
    const reporterRole: ChatReportParticipantRole = actor.role;
    const reportedUserId =
      actor.role === "user"
        ? conversation.advisor_id
        : conversation.session_id;
    const reportedUserRole: ChatReportParticipantRole =
      actor.role === "user" ? "advisor" : "user";

    if (!reportedUserId || reporterId === reportedUserId) {
      res.status(400).json({
        success: false,
        message: "You cannot report yourself.",
      });
      return;
    }

    const snapshots: Array<{
      message_id: string;
      sender: "user" | "advisor";
      type: "text" | "audio";
      text: string;
      timestamp: Date;
    }> = [];

    if (messageId) {
      const targetMsg = conversation.messages.find(
        (m: { message_id?: string }) => m.message_id === messageId,
      );
      if (!targetMsg) {
        res.status(404).json({
          success: false,
          message: "The referenced message was not found in this conversation.",
        });
        return;
      }

      const safeMsg = sanitizeMessageForClient(targetMsg, conversationId);
      snapshots.push({
        message_id: String(safeMsg.message_id),
        sender: safeMsg.sender === "advisor" ? "advisor" : "user",
        type: safeMsg.type === "audio" ? "audio" : "text",
        text:
          safeMsg.type === "audio"
            ? "[Voice note]"
            : sanitizeReportText(safeMsg.text ?? "", 4000),
        timestamp: safeMsg.timestamp ? new Date(safeMsg.timestamp) : new Date(),
      });
    }

    const existingDuplicate = await ChatReport.findOne({
      reporter_id: reporterId,
      reporter_role: reporterRole,
      conversation_id: conversationId,
      message_id: messageId,
      status: { $in: ["pending", "under_review"] },
    });

    if (existingDuplicate && !shouldBlockUser) {
      res.status(409).json({
        success: false,
        message:
          "You already have an active report for this conversation. An administrator is reviewing it.",
      });
      return;
    }

    if (shouldBlockUser) {
      conversation.blocked_by_advisor = true;
      conversation.blocked_at = new Date();
      conversation.blocked_reason = description;
      await conversation.save();
    }

    if (existingDuplicate && shouldBlockUser) {
      existingDuplicate.blocked_by_advisor = true;
      existingDuplicate.administrative_action = "user_blocked";
      existingDuplicate.action_history.push({
        action_id: randomUUID(),
        admin_id: reporterId,
        action_type: "admin_action",
        from_status: existingDuplicate.status,
        to_status: existingDuplicate.status,
        administrative_action: "user_blocked",
        note: `Advisor blocked user in conversation (${rawCategory}): ${description}`,
        created_at: new Date(),
      });
      await existingDuplicate.save();

      const io = getIO();
      if (io) {
        io.to("admins").emit("chat_report_created", {
          report_id: existingDuplicate.report_id,
          reporter_role: existingDuplicate.reporter_role,
          reported_user_role: existingDuplicate.reported_user_role,
          report_category: existingDuplicate.report_category,
          blocked_by_advisor: true,
          status: existingDuplicate.status,
          created_at: existingDuplicate.created_at,
        });
      }

      res.status(200).json({
        success: true,
        message: "User blocked and report escalated to administrator.",
        report: {
          _id: String(existingDuplicate._id),
          report_id: existingDuplicate.report_id,
          conversation_id: existingDuplicate.conversation_id,
          message_id: existingDuplicate.message_id,
          report_category: existingDuplicate.report_category,
          blocked_by_advisor: true,
          status: existingDuplicate.status,
          created_at: existingDuplicate.created_at,
        },
      });
      return;
    }

    const created = await ChatReport.create({
      report_id: generateChatReportId(),
      reporter_id: reporterId,
      reporter_role: reporterRole,
      reported_user_id: reportedUserId,
      reported_user_role: reportedUserRole,
      conversation_id: conversationId,
      message_id: messageId,
      report_category: rawCategory,
      report_description: description,
      evidence: {
        note: evidenceNote,
        message_snapshots: snapshots,
      },
      status: "pending",
      admin_notes: "",
      assigned_admin_id: null,
      blocked_by_advisor: shouldBlockUser,
      administrative_action: shouldBlockUser ? "user_blocked" : "none",
      action_history: [
        {
          action_id: randomUUID(),
          admin_id: reporterId,
          action_type: "submitted",
          from_status: null,
          to_status: "pending",
          administrative_action: shouldBlockUser ? "user_blocked" : "none",
          note: shouldBlockUser
            ? `Advisor reported and blocked user (${rawCategory}).`
            : `Report submitted (${rawCategory}).`,
          created_at: new Date(),
        },
      ],
    });

    const io = getIO();
    if (io) {
      io.to("admins").emit("chat_report_created", {
        report_id: created.report_id,
        reporter_role: created.reporter_role,
        reported_user_role: created.reported_user_role,
        report_category: created.report_category,
        blocked_by_advisor: shouldBlockUser,
        status: created.status,
        created_at: created.created_at,
      });
    }

    res.status(201).json({
      success: true,
      message: shouldBlockUser
        ? "User blocked and report submitted for administrator review."
        : "Report submitted safely for administrator review.",
      report: {
        _id: String(created._id),
        report_id: created.report_id,
        conversation_id: created.conversation_id,
        message_id: created.message_id,
        report_category: created.report_category,
        blocked_by_advisor: shouldBlockUser,
        status: created.status,
        created_at: created.created_at,
      },
    });
  } catch (error) {
    console.error("Submit chat report error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to submit report.",
    });
  }
};

// GET /api/chat-reports/my
export const getMyChatReports = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const convReq = req as ConversationRequest;
    const actor = convReq.conversationActor;
    if (!actor || (actor.role !== "user" && actor.role !== "advisor")) {
      res.status(401).json({
        success: false,
        message: "Authenticated user or advisor session required.",
      });
      return;
    }

    const reporterId =
      actor.role === "user" ? actor.safelink_id : actor.advisor_id;

    const reports = await ChatReport.find({
      reporter_id: reporterId,
      reporter_role: actor.role,
    })
      .sort({ created_at: -1 })
      .select(
        "report_id conversation_id message_id report_category status created_at updated_at",
      )
      .lean();

    res.status(200).json({
      success: true,
      reports,
    });
  } catch (error) {
    console.error("Get my chat reports error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve your reports.",
    });
  }
};

// GET /api/chat-reports/admin
export const adminGetChatReports = async (
  req: AdminRequest,
  res: Response,
): Promise<void> => {
  try {
    if (!req.admin?.admin_id) {
      res.status(401).json({
        success: false,
        message: "Admin authentication required.",
      });
      return;
    }

    const {
      status,
      reporter_role,
      reported_user_role,
      category,
      blocked,
      search,
    } = req.query;

    const filter: Record<string, unknown> = {};
    if (typeof status === "string" && status !== "all") {
      if (!isValidStatus(status)) {
        res.status(400).json({ success: false, message: "Invalid status filter." });
        return;
      }
      filter.status = status;
    }
    if (reporter_role === "user" || reporter_role === "advisor") {
      filter.reporter_role = reporter_role;
    }
    if (reported_user_role === "user" || reported_user_role === "advisor") {
      filter.reported_user_role = reported_user_role;
    }
    if (typeof category === "string" && category !== "all") {
      if (!isValidCategory(category)) {
        res.status(400).json({ success: false, message: "Invalid category filter." });
        return;
      }
      filter.report_category = category;
    }
    if (blocked === "true") {
      filter.blocked_by_advisor = true;
    }

    const [
      total,
      pending,
      under_review,
      resolved,
      dismissed,
      blocked_count,
      matchingReports,
    ] = await Promise.all([
      ChatReport.countDocuments(),
      ChatReport.countDocuments({ status: "pending" }),
      ChatReport.countDocuments({ status: "under_review" }),
      ChatReport.countDocuments({ status: "resolved" }),
      ChatReport.countDocuments({ status: "dismissed" }),
      ChatReport.countDocuments({ blocked_by_advisor: true }),
      ChatReport.find(filter).sort({ created_at: -1 }).lean(),
    ]);

    const advisorIds: string[] = [];
    for (const r of matchingReports) {
      if (r.reporter_role === "advisor") advisorIds.push(r.reporter_id);
      if (r.reported_user_role === "advisor") advisorIds.push(r.reported_user_id);
    }
    const advisorMap = await loadAdvisorMap(advisorIds);

    let serialized = matchingReports.map((r) =>
      serializeAdminReportSummary(r, advisorMap),
    );

    if (typeof search === "string" && search.trim()) {
      const q = search.trim().toLowerCase();
      serialized = serialized.filter(
        (item) =>
          item.report_id.toLowerCase().includes(q) ||
          item.reporter_id.toLowerCase().includes(q) ||
          item.reported_user_id.toLowerCase().includes(q) ||
          item.reporter.display_name.toLowerCase().includes(q) ||
          item.reported_person.display_name.toLowerCase().includes(q) ||
          item.report_category.toLowerCase().includes(q) ||
          item.report_description.toLowerCase().includes(q),
      );
    }

    res.status(200).json({
      success: true,
      summary: {
        total,
        pending,
        under_review,
        resolved,
        dismissed,
        blocked: blocked_count,
      },
      reports: serialized,
    });
  } catch (error) {
    console.error("Admin get chat reports error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load chat reports.",
    });
  }
};

// GET /api/chat-reports/admin/:reportId
export const adminGetChatReportDetail = async (
  req: AdminRequest,
  res: Response,
): Promise<void> => {
  try {
    if (!req.admin?.admin_id) {
      res.status(401).json({
        success: false,
        message: "Admin authentication required.",
      });
      return;
    }

    const reportId = Array.isArray(req.params.reportId)
      ? req.params.reportId[0]
      : req.params.reportId;

    if (!reportId) {
      res.status(400).json({ success: false, message: "Report ID is required." });
      return;
    }

    const report = await findReportByAnyId(reportId);
    if (!report) {
      res.status(404).json({ success: false, message: "Chat report not found." });
      return;
    }

    const advisorIds: string[] = [];
    if (report.reporter_role === "advisor") advisorIds.push(report.reporter_id);
    if (report.reported_user_role === "advisor") {
      advisorIds.push(report.reported_user_id);
    }

    const [advisorMap, conversationDoc] = await Promise.all([
      loadAdvisorMap(advisorIds),
      Conversation.findOne({ conversation_id: report.conversation_id }),
    ]);

    const safeConversation = conversationDoc
      ? sanitizeConversationForClient(conversationDoc)
      : null;

    const formattedConversation = safeConversation
      ? {
          conversation_id: safeConversation.conversation_id,
          advisor_type: safeConversation.advisor_type,
          urgent: Boolean(safeConversation.urgent),
          blocked_by_advisor: Boolean(safeConversation.blocked_by_advisor),
          blocked_reason: safeConversation.blocked_reason || "",
          created_at: safeConversation.created_at,
          messages: (safeConversation.messages || []).map((msg: any) => ({
            message_id: msg.message_id,
            sender: msg.sender,
            type: msg.type || "text",
            text:
              msg.deleted || msg.deleted_for_everyone
                ? "[Message deleted]"
                : msg.type === "audio"
                  ? "[Voice note]"
                  : msg.text || "",
            timestamp: msg.timestamp,
            edited: Boolean(msg.edited),
            deleted: Boolean(msg.deleted || msg.deleted_for_everyone),
            is_reported_message: Boolean(
              report.message_id && msg.message_id === report.message_id,
            ),
          })),
        }
      : null;

    const reportedMessage =
      formattedConversation?.messages.find((m: any) => m.is_reported_message) ??
      report.evidence?.message_snapshots?.[0] ??
      null;

    res.status(200).json({
      success: true,
      report: serializeAdminReportSummary(report, advisorMap),
      conversation: formattedConversation,
      reported_message: reportedMessage,
    });
  } catch (error) {
    console.error("Admin get chat report detail error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load report details.",
    });
  }
};

// PATCH /api/chat-reports/admin/:reportId
export const adminUpdateChatReport = async (
  req: AdminRequest,
  res: Response,
): Promise<void> => {
  try {
    const adminId = req.admin?.admin_id;
    if (!adminId) {
      res.status(401).json({
        success: false,
        message: "Admin authentication required.",
      });
      return;
    }

    const reportId = Array.isArray(req.params.reportId)
      ? req.params.reportId[0]
      : req.params.reportId;

    if (!reportId) {
      res.status(400).json({ success: false, message: "Report ID is required." });
      return;
    }

    const report = await findReportByAnyId(reportId);
    if (!report) {
      res.status(404).json({ success: false, message: "Chat report not found." });
      return;
    }

    const {
      status: rawStatus,
      admin_notes: rawNotes,
      administrative_action: rawAction,
      action_note: rawActionNote,
      assign_to_me: assignToMe,
    } = (req.body ?? {}) as Record<string, unknown>;

    const previousStatus = report.status;
    let nextStatus = report.status;
    let statusChanged = false;

    if (rawStatus !== undefined) {
      if (!isValidStatus(rawStatus)) {
        res.status(400).json({
          success: false,
          message: "Invalid report status.",
        });
        return;
      }
      if (rawStatus !== report.status) {
        nextStatus = rawStatus;
        report.status = rawStatus;
        statusChanged = true;
      }
    }

    let nextAction: ChatReportAdminAction = report.administrative_action;
    let actionChanged = false;
    if (rawAction !== undefined) {
      if (!isValidAdminAction(rawAction)) {
        res.status(400).json({
          success: false,
          message: "Invalid administrative action.",
        });
        return;
      }
      if (rawAction !== report.administrative_action) {
        nextAction = rawAction;
        report.administrative_action = rawAction;
        actionChanged = true;
      }
    }

    let notesChanged = false;
    if (rawNotes !== undefined) {
      const sanitizedNotes = sanitizeReportText(rawNotes, 2000);
      if (sanitizedNotes !== report.admin_notes) {
        report.admin_notes = sanitizedNotes;
        notesChanged = true;
      }
    }

    if (assignToMe === true || !report.assigned_admin_id) {
      report.assigned_admin_id = adminId;
    }

    // Apply account-level administrative action on advisor when explicitly requested.
    const advisorIdInReport =
      report.reported_user_role === "advisor"
        ? report.reported_user_id
        : report.reporter_role === "advisor"
          ? report.reporter_id
          : null;

    if (
      advisorIdInReport &&
      (nextAction === "advisor_deactivated" ||
        nextAction === "advisor_reactivated") &&
      actionChanged
    ) {
      const shouldActivate = nextAction === "advisor_reactivated";
      await Advisor.updateOne(
        { advisor_id: advisorIdInReport },
        {
          $set: { active: shouldActivate },
          ...(shouldActivate ? {} : { $inc: { token_version: 1 } }),
        },
      );
    }

    if (
      (nextAction === "user_blocked" || nextAction === "user_unblocked") &&
      actionChanged
    ) {
      const shouldBlock = nextAction === "user_blocked";
      report.blocked_by_advisor = shouldBlock;
      await Conversation.updateOne(
        { conversation_id: report.conversation_id },
        {
          $set: {
            blocked_by_advisor: shouldBlock,
            blocked_at: shouldBlock ? new Date() : null,
            blocked_reason: shouldBlock ? report.report_description : "",
          },
        },
      );
    }

    const actionNote = sanitizeReportText(rawActionNote, 1000);
    if (statusChanged || actionChanged || notesChanged || actionNote) {
      const actionType = actionChanged
        ? "admin_action"
        : statusChanged
          ? "status_updated"
          : "note_added";

      const defaultNoteParts: string[] = [];
      if (statusChanged) {
        defaultNoteParts.push(`Status changed from ${previousStatus} to ${nextStatus}.`);
      }
      if (actionChanged) {
        defaultNoteParts.push(`Administrative action: ${nextAction}.`);
      }
      if (notesChanged && !statusChanged && !actionChanged) {
        defaultNoteParts.push("Admin notes updated.");
      }

      report.action_history.push({
        action_id: randomUUID(),
        admin_id: adminId,
        action_type: actionType,
        from_status: previousStatus,
        to_status: nextStatus,
        administrative_action: nextAction,
        note: actionNote || report.admin_notes || defaultNoteParts.join(" "),
        created_at: new Date(),
      });
    }

    await report.save();

    const advisorIds: string[] = [];
    if (report.reporter_role === "advisor") advisorIds.push(report.reporter_id);
    if (report.reported_user_role === "advisor") {
      advisorIds.push(report.reported_user_id);
    }
    const advisorMap = await loadAdvisorMap(advisorIds);

    res.status(200).json({
      success: true,
      message: "Chat report updated successfully.",
      report: serializeAdminReportSummary(report, advisorMap),
    });
  } catch (error) {
    console.error("Admin update chat report error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update chat report.",
    });
  }
};
