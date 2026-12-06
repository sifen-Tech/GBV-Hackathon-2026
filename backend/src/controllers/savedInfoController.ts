import { randomUUID } from "crypto";
import { Request, Response } from "express";

import { ConversationRequest } from "../middleware/conversationAuthMiddleware";
import Conversation, { type AdvisorType } from "../models/Conversation";
import {
  SavedInformation,
  type ISavedInformation,
} from "../models/SavedInformation";
import { SharedInformationLog } from "../models/SharedInformationLog";
import {
  sanitizeConversationForClient,
  sanitizeMessageForClient,
} from "../services/audioStorageService";
import {
  decryptConversationMessageText,
  encryptConversationMessageText,
} from "../services/crypto/recordCryptoService";
import { encryptString } from "../services/crypto/encryptionService";
import {
  buildSmartSuggestionsFromMessages,
  type AnalyzedMessageInput,
} from "../services/sharedInfoSuggestionService";
import { getIO } from "../socket/ioInstance";

const VALID_ADVISOR_TYPES: readonly AdvisorType[] = [
  "medical",
  "legal",
  "psychological",
];

const ADVISOR_TYPE_LABELS: Record<AdvisorType, string> = {
  medical: "Medical Advisor",
  legal: "Legal Advisor",
  psychological: "Psychological Advisor",
};

function sanitizeContent(value: unknown, maxLength = 4000): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, maxLength);
}

function serializeSavedItem(
  doc: ISavedInformation | Record<string, any>,
  userId: string,
) {
  return {
    id: doc.saved_info_id,
    saved_info_id: doc.saved_info_id,
    user_id: doc.user_id,
    source_conversation_id: doc.source_conversation_id,
    source_advisor_id: doc.source_advisor_id,
    source_advisor_type: doc.source_advisor_type,
    original_message_id: doc.original_message_id ?? null,
    saved_content: doc.saved_content
      ? decryptConversationMessageText(doc.saved_content, userId)
      : "",
    suggestion_tags: Array.isArray(doc.suggestion_tags)
      ? doc.suggestion_tags
      : [],
    created_at: doc.created_at,
    updated_at: doc.updated_at,
  };
}

function getAuthenticatedSurvivorId(req: Request, res: Response): string | null {
  const convReq = req as ConversationRequest;
  const actor = convReq.conversationActor;
  if (!actor || actor.role !== "user" || !actor.safelink_id) {
    res.status(403).json({
      success: false,
      message: "Only authenticated users can manage saved information.",
    });
    return null;
  }
  return actor.safelink_id;
}

// GET /api/saved-info
export const listSavedInformation = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = getAuthenticatedSurvivorId(req, res);
    if (!userId) return;

    const filter: Record<string, unknown> = { user_id: userId };
    if (
      typeof req.query.source_conversation_id === "string" &&
      req.query.source_conversation_id.trim()
    ) {
      filter.source_conversation_id = req.query.source_conversation_id.trim();
    }
    if (
      typeof req.query.source_advisor_type === "string" &&
      (VALID_ADVISOR_TYPES as readonly string[]).includes(
        req.query.source_advisor_type,
      )
    ) {
      filter.source_advisor_type = req.query.source_advisor_type;
    }

    const items = await SavedInformation.find(filter)
      .sort({ created_at: -1 })
      .lean();

    res.status(200).json({
      success: true,
      items: items.map((item) => serializeSavedItem(item, userId)),
    });
  } catch (error) {
    console.error("List saved information error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load saved information.",
    });
  }
};

// POST /api/saved-info
export const createSavedInformation = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = getAuthenticatedSurvivorId(req, res);
    if (!userId) return;

    const {
      source_conversation_id: rawConversationId,
      original_message_id: rawMessageId,
      saved_content: rawContent,
      suggestion_tags: rawTags,
    } = (req.body ?? {}) as Record<string, unknown>;

    const sourceConversationId =
      typeof rawConversationId === "string" ? rawConversationId.trim() : "";
    if (!sourceConversationId) {
      res.status(400).json({
        success: false,
        message: "Source conversation ID is required.",
      });
      return;
    }

    const conversation = await Conversation.findOne({
      conversation_id: sourceConversationId,
      session_id: userId,
      hidden_for_user: { $ne: true },
    });

    if (!conversation) {
      res.status(404).json({
        success: false,
        message: "Conversation not found.",
      });
      return;
    }

    const originalMessageId =
      typeof rawMessageId === "string" && rawMessageId.trim()
        ? rawMessageId.trim()
        : null;

    let fallbackText = "";
    if (originalMessageId) {
      const targetMsg = conversation.messages.find(
        (m: { message_id?: string }) => m.message_id === originalMessageId,
      );
      if (!targetMsg || targetMsg.deleted || targetMsg.deleted_for_user || targetMsg.deleted_for_everyone) {
        res.status(404).json({
          success: false,
          message: "Message not found in this conversation.",
        });
        return;
      }
      if (targetMsg.type === "audio" || targetMsg.exclude_from_shared_context) {
        res.status(400).json({
          success: false,
          message: "Voice notes cannot be saved for cross-advisor sharing.",
        });
        return;
      }
      const decryptedMsg = sanitizeMessageForClient(
        targetMsg,
        conversation.conversation_id,
      );
      fallbackText = sanitizeContent(decryptedMsg.text, 4000);
    }

    const cleanContent = sanitizeContent(rawContent, 4000) || fallbackText;
    if (cleanContent.length < 3) {
      res.status(400).json({
        success: false,
        message: "Saved information must be at least 3 characters long.",
      });
      return;
    }

    const tags = Array.isArray(rawTags)
      ? rawTags
          .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          .map((t) => sanitizeContent(t, 60))
          .slice(0, 8)
      : [];

    if (originalMessageId) {
      const existing = await SavedInformation.findOne({
        user_id: userId,
        source_conversation_id: sourceConversationId,
        original_message_id: originalMessageId,
      });
      if (existing) {
        existing.saved_content = encryptString(cleanContent, userId);
        if (tags.length > 0) existing.suggestion_tags = tags;
        await existing.save();
        res.status(200).json({
          success: true,
          message: "Saved information updated.",
          item: serializeSavedItem(existing, userId),
        });
        return;
      }
    }

    const created = await SavedInformation.create({
      saved_info_id: `SI-${randomUUID()}`,
      user_id: userId,
      source_conversation_id: conversation.conversation_id,
      source_advisor_id: conversation.advisor_id,
      source_advisor_type: conversation.advisor_type,
      original_message_id: originalMessageId,
      saved_content: encryptString(cleanContent, userId),
      suggestion_tags: tags,
      encryption_version: "v1",
    });

    res.status(201).json({
      success: true,
      message: "Information saved to your private list.",
      item: serializeSavedItem(created, userId),
    });
  } catch (error) {
    console.error("Create saved information error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to save information.",
    });
  }
};

// PATCH /api/saved-info/:savedInfoId
export const updateSavedInformation = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = getAuthenticatedSurvivorId(req, res);
    if (!userId) return;

    const savedInfoId = Array.isArray(req.params.savedInfoId)
      ? req.params.savedInfoId[0]
      : req.params.savedInfoId;

    if (!savedInfoId?.trim()) {
      res.status(400).json({
        success: false,
        message: "Saved information ID is required.",
      });
      return;
    }

    const item = await SavedInformation.findOne({
      saved_info_id: savedInfoId.trim(),
      user_id: userId,
    });

    if (!item) {
      res.status(404).json({
        success: false,
        message: "Saved information not found.",
      });
      return;
    }

    const cleanContent = sanitizeContent(req.body?.saved_content, 4000);
    if (cleanContent.length < 3) {
      res.status(400).json({
        success: false,
        message: "Saved information must be at least 3 characters long.",
      });
      return;
    }

    item.saved_content = encryptString(cleanContent, userId);
    await item.save();

    res.status(200).json({
      success: true,
      message: "Saved information updated.",
      item: serializeSavedItem(item, userId),
    });
  } catch (error) {
    console.error("Update saved information error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update saved information.",
    });
  }
};

// DELETE /api/saved-info/:savedInfoId
export const deleteSavedInformation = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = getAuthenticatedSurvivorId(req, res);
    if (!userId) return;

    const savedInfoId = Array.isArray(req.params.savedInfoId)
      ? req.params.savedInfoId[0]
      : req.params.savedInfoId;

    if (!savedInfoId?.trim()) {
      res.status(400).json({
        success: false,
        message: "Saved information ID is required.",
      });
      return;
    }

    const deleted = await SavedInformation.findOneAndDelete({
      saved_info_id: savedInfoId.trim(),
      user_id: userId,
    });

    if (!deleted) {
      res.status(404).json({
        success: false,
        message: "Saved information not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Saved information removed.",
      saved_info_id: savedInfoId.trim(),
    });
  } catch (error) {
    console.error("Delete saved information error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to remove saved information.",
    });
  }
};

// GET /api/saved-info/suggestions
export const getSmartSuggestions = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = getAuthenticatedSurvivorId(req, res);
    if (!userId) return;

    const targetAdvisorType =
      typeof req.query.target_advisor_type === "string" &&
      (VALID_ADVISOR_TYPES as readonly string[]).includes(
        req.query.target_advisor_type,
      )
        ? (req.query.target_advisor_type as AdvisorType)
        : undefined;

    const sourceConversationId =
      typeof req.query.source_conversation_id === "string" &&
      req.query.source_conversation_id.trim()
        ? req.query.source_conversation_id.trim()
        : undefined;

    const excludeConversationId =
      typeof req.query.exclude_conversation_id === "string" &&
      req.query.exclude_conversation_id.trim()
        ? req.query.exclude_conversation_id.trim()
        : undefined;

    const convoFilter: Record<string, unknown> = {
      session_id: userId,
      hidden_for_user: { $ne: true },
    };
    if (sourceConversationId) {
      convoFilter.conversation_id = sourceConversationId;
    }

    const [conversations, savedItems] = await Promise.all([
      Conversation.find(convoFilter).sort({ created_at: -1 }),
      SavedInformation.find({ user_id: userId })
        .select("original_message_id")
        .lean(),
    ]);

    const savedMessageIds = new Set<string>(
      savedItems
        .map((s) => s.original_message_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    );

    const analyzedMessages: AnalyzedMessageInput[] = [];
    for (const rawConvo of conversations) {
      if (
        excludeConversationId &&
        rawConvo.conversation_id === excludeConversationId
      ) {
        continue;
      }
      const safeConvo = sanitizeConversationForClient(rawConvo, "user");
      for (const msg of safeConvo.messages || []) {
        analyzedMessages.push({
          message_id: msg.message_id,
          conversation_id: safeConvo.conversation_id,
          advisor_id: safeConvo.advisor_id,
          advisor_type: safeConvo.advisor_type,
          sender: msg.sender,
          type: msg.type,
          text: msg.text,
          timestamp: msg.timestamp,
          deleted: msg.deleted,
          deleted_for_user: msg.deleted_for_user,
          deleted_for_everyone: msg.deleted_for_everyone,
          exclude_from_shared_context: msg.exclude_from_shared_context,
        });
      }
    }

    const suggestions = buildSmartSuggestionsFromMessages(analyzedMessages, {
      targetAdvisorType,
      savedMessageIds,
    });

    res.status(200).json({
      success: true,
      suggestions,
    });
  } catch (error) {
    console.error("Get smart suggestions error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to generate suggestions.",
    });
  }
};

// GET /api/saved-info/shared-history
export const listSharedInformationHistory = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = getAuthenticatedSurvivorId(req, res);
    if (!userId) return;

    const logs = await SharedInformationLog.find({ shared_by_user_id: userId })
      .sort({ shared_at: -1 })
      .lean();

    res.status(200).json({
      success: true,
      history: logs.map((log) => ({
        share_id: log.share_id,
        shared_by_user_id: log.shared_by_user_id,
        recipient_conversation_id: log.recipient_conversation_id,
        recipient_advisor_id: log.recipient_advisor_id,
        recipient_advisor_type: log.recipient_advisor_type,
        source_advisor_types: log.source_advisor_types ?? [],
        selected_information_ids: log.selected_information_ids ?? [],
        shared_content: log.shared_content
          ? decryptConversationMessageText(
              log.shared_content,
              log.recipient_conversation_id,
            )
          : "",
        user_consent: Boolean(log.user_consent),
        shared_at: log.shared_at,
      })),
    });
  } catch (error) {
    console.error("List shared information history error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to load shared information history.",
    });
  }
};

// POST /api/saved-info/share
export const shareSavedInformationWithAdvisor = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const userId = getAuthenticatedSurvivorId(req, res);
    if (!userId) return;

    const {
      recipient_conversation_id: rawRecipientConvoId,
      selected_information_ids: rawSelectedIds,
      custom_edits: rawCustomEdits,
      user_consent: userConsent,
    } = (req.body ?? {}) as Record<string, unknown>;

    if (userConsent !== true) {
      res.status(400).json({
        success: false,
        message:
          "Explicit user consent confirmation is required before sharing information.",
      });
      return;
    }

    const recipientConversationId =
      typeof rawRecipientConvoId === "string" ? rawRecipientConvoId.trim() : "";
    if (!recipientConversationId) {
      res.status(400).json({
        success: false,
        message: "Recipient conversation ID is required.",
      });
      return;
    }

    if (!Array.isArray(rawSelectedIds) || rawSelectedIds.length === 0) {
      res.status(400).json({
        success: false,
        message: "Select at least one saved item to share.",
      });
      return;
    }

    const selectedIds = Array.from(
      new Set(
        rawSelectedIds
          .filter((id): id is string => typeof id === "string")
          .map((id) => id.trim())
          .filter(Boolean),
      ),
    );
    if (selectedIds.length === 0) {
      res.status(400).json({
        success: false,
        message: "Select at least one saved item to share.",
      });
      return;
    }

    const recipientConversation = await Conversation.findOne({
      conversation_id: recipientConversationId,
      session_id: userId,
      hidden_for_user: { $ne: true },
    });

    if (!recipientConversation) {
      res.status(404).json({
        success: false,
        message: "Recipient conversation not found.",
      });
      return;
    }

    if (recipientConversation.blocked_by_advisor) {
      res.status(403).json({
        success: false,
        message: "Cannot share information in a restricted conversation.",
      });
      return;
    }

    // Load strictly saved items owned by this user.
    const savedDocs = await SavedInformation.find({
      saved_info_id: { $in: selectedIds },
      user_id: userId,
    });

    if (savedDocs.length !== selectedIds.length) {
      res.status(403).json({
        success: false,
        message:
          "One or more selected items could not be verified for your account.",
      });
      return;
    }

    const docMap = new Map<string, ISavedInformation>();
    for (const d of savedDocs) {
      docMap.set(d.saved_info_id, d);
    }

    const customEdits =
      rawCustomEdits &&
      typeof rawCustomEdits === "object" &&
      !Array.isArray(rawCustomEdits)
        ? (rawCustomEdits as Record<string, unknown>)
        : {};

    const sourceTypes = new Set<AdvisorType>();
    const formattedLines: string[] = [];

    for (const id of selectedIds) {
      const doc = docMap.get(id)!;
      const sourceType = doc.source_advisor_type as AdvisorType;
      sourceTypes.add(sourceType);

      const originalText = decryptConversationMessageText(
        doc.saved_content,
        userId,
      );
      const editedText =
        typeof customEdits[id] === "string"
          ? sanitizeContent(customEdits[id], 4000)
          : "";
      const finalText = editedText || originalText;

      if (finalText) {
        const label = ADVISOR_TYPE_LABELS[sourceType] || "Previous Advisor";
        formattedLines.push(`• [${label}] ${finalText}`);
      }
    }

    if (formattedLines.length === 0) {
      res.status(400).json({
        success: false,
        message: "No shareable text content was selected.",
      });
      return;
    }

    const shareId = `SH-${randomUUID()}`;
    const sharedAt = new Date();
    const formattedHeader = "Shared Information from Previous Advisor";
    const plainSharedContent = `${formattedHeader}\n${formattedLines.join("\n")}`.slice(
      0,
      4000,
    );

    const encryptedForRecipient = encryptConversationMessageText(
      plainSharedContent,
      recipientConversation.conversation_id,
    );

    const sourceAdvisorTypesArray = Array.from(sourceTypes);

    // Record explicit consent & audit log without exposing source conversations.
    const log = await SharedInformationLog.create({
      share_id: shareId,
      shared_by_user_id: userId,
      recipient_conversation_id: recipientConversation.conversation_id,
      recipient_advisor_id: recipientConversation.advisor_id,
      recipient_advisor_type: recipientConversation.advisor_type,
      source_advisor_types: sourceAdvisorTypesArray,
      selected_information_ids: selectedIds,
      shared_content: encryptedForRecipient,
      user_consent: true,
      encryption_version: "v1",
      shared_at: sharedAt,
    });

    const newMessage = {
      message_id: randomUUID(),
      sender: "user" as const,
      type: "text" as const,
      text: encryptedForRecipient,
      timestamp: sharedAt,
      edited: false,
      deleted: false,
      deleted_at: null,
      deleted_for_user: false,
      deleted_for_advisor: false,
      seen_at: null,
      reply_to: null,
    };

    recipientConversation.messages.push(newMessage);
    recipientConversation.encryption_version = "v1";
    recipientConversation.hidden_for_advisor = false;
    if (!Array.isArray(recipientConversation.shared_advisor_contexts)) {
      recipientConversation.shared_advisor_contexts = [];
    }
    recipientConversation.shared_advisor_contexts.push({
      share_id: shareId,
      source_advisor_types: sourceAdvisorTypesArray,
      selected_information_ids: selectedIds,
      shared_content: encryptedForRecipient,
      user_consent: true,
      shared_at: sharedAt,
    });

    await recipientConversation.save();

    const safeMessage = sanitizeMessageForClient(
      newMessage,
      recipientConversation.conversation_id,
    );
    const safeConversation = sanitizeConversationForClient(
      recipientConversation,
      "user",
    );

    const io = getIO();
    if (io) {
      io.to(recipientConversation.conversation_id)
        .to(`user-advisor:${recipientConversation.conversation_id}`)
        .emit("new_message", {
          conversation_id: recipientConversation.conversation_id,
          message: safeMessage,
        });
      io.to(`advisor:${recipientConversation.advisor_id}`).emit(
        "conversation_updated",
        {
          conversation_id: recipientConversation.conversation_id,
          message: safeMessage,
        },
      );
    }

    res.status(201).json({
      success: true,
      message: "Selected information shared with your advisor.",
      conversation: safeConversation,
      shared_log: {
        share_id: log.share_id,
        recipient_advisor_id: log.recipient_advisor_id,
        recipient_advisor_type: log.recipient_advisor_type,
        selected_information_ids: log.selected_information_ids,
        shared_content: plainSharedContent,
        user_consent: log.user_consent,
        shared_at: log.shared_at,
      },
    });
  } catch (error) {
    console.error("Share saved information error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to share selected information.",
    });
  }
};
