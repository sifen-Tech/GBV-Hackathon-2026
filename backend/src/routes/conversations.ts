import { Router } from "express";
import Conversation from "../models/Conversation";
import Advisor from "../models/Advisor";
import { getMyConversations } from "../controllers/AdvisorDashboardController";
import {
  AdvisorRequest,
  advisorAuthMiddleware,
} from "../middleware/advisorAuthMiddleware";
import {
  authorizeParticipantConversation,
  authorizeAdvisorConversation,
  ConversationRequest,
  participantConversationAuth,
  userConversationAuth,
} from "../middleware/conversationAuthMiddleware";
import {
  extractAuthToken,
  verifyAndLoadActor,
} from "../middleware/authMiddleware";
import {
  audioUploadMulter,
  audioUploadRateLimiter,
} from "../middleware/voiceUploadMiddleware";
import {
  getConversationAudioUrl,
  resolveConversationActor,
  streamConversationAudio,
  uploadConversationVoiceNote,
} from "../controllers/voiceNoteController";
import {
  createConversationRequest,
  isSupportedType,
  permanentlyDeleteConversation,
} from "../services/advisorService";
import {
  deleteAudioFile,
  deleteAudioFilesForMessages,
  sanitizeConversationForClient,
  sanitizeMessageForClient,
} from "../services/audioStorageService";
import { encryptString } from "../services/crypto/encryptionService";
import { encryptRecommendation } from "../services/crypto/recordCryptoService";
import { getIO } from "../socket/ioInstance";

const router = Router();

// Reject any request carrying a revoked or invalid Bearer/cookie token.
router.use(async (req, res, next) => {
  try {
    const token = extractAuthToken(req);
    if (token) {
      const actor = await verifyAndLoadActor(token);
      if (!actor) {
        return res.status(401).json({
          success: false,
          message: "Invalid or expired authentication session.",
        });
      }
    }
    next();
  } catch {
    next();
  }
});

const createMessageId = () =>
  `MSG-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const normalizeMessages = (conversation: any): boolean => {
  let changed = false;

  conversation.messages.forEach(
    (message: {
      message_id?: string;
      type?: string;
      deleted?: boolean;
      deleted_at?: Date | null;
      seen_at?: Date | null;
      reply_to?: string | null;
    }) => {
      if (!message.message_id) {
        message.message_id = createMessageId();
        changed = true;
      }

      if (!message.type) {
        message.type = "text";
        changed = true;
      }

      if (message.deleted === undefined) {
        message.deleted = false;
        changed = true;
      }

      if (message.deleted_at === undefined) {
        message.deleted_at = null;
        changed = true;
      }

      if (message.seen_at === undefined) {
        message.seen_at = null;
        changed = true;
      }

      if (message.reply_to === undefined) {
        message.reply_to = null;
        changed = true;
      }
    },
  );

  return changed;
};

/*
 * POST /:id/audio
 *
 * Upload a voice note for a conversation.
 */
router.post(
  "/:id/audio",
  audioUploadRateLimiter,
  audioUploadMulter,
  uploadConversationVoiceNote,
);

/*
 * GET /:id/messages/:messageId/audio
 *
 * Returns a short-lived (~5 min) signed URL for an authorized participant.
 */
router.get("/:id/messages/:messageId/audio", getConversationAudioUrl);

/*
 * GET /:id/messages/:messageId/audio/stream
 *
 * Streams private audio when given a valid short-lived signed token.
 */
router.get("/:id/messages/:messageId/audio/stream", streamConversationAudio);

/*
 * DELETE /:id/messages
 *
 * Hides the conversation from the authenticated participant's view.
 * Clears conversation messages ("everyone" deletes stored audio files too;
 * "me" only hides messages for the requesting side).
 */
router.delete(
  "/:id/messages",
  participantConversationAuth,
  authorizeParticipantConversation,
  async (req: ConversationRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const conversation = req.authorizedConversation!;
    const actorRole = req.conversationActor!.role;
    const rawDeleteType = req.body?.deleteType ?? req.query?.deleteType;
    const deleteType = rawDeleteType === "me" ? "me" : "everyone";

    normalizeMessages(conversation);

    if (deleteType === "me") {
      conversation.messages.forEach((message: any) => {
        if (actorRole === "user") {
          message.deleted_for_user = true;
        } else {
          message.deleted_for_advisor = true;
        }
      });

      await conversation.save();

      return res.status(200).json({
        success: true,
        message: "Conversation messages hidden for you",
        conversation: sanitizeConversationForClient(conversation, actorRole),
      });
    }

    await deleteAudioFilesForMessages(conversation.messages);

    conversation.messages = [];
    conversation.urgent = false;

    await conversation.save();

    const safeConversation = sanitizeConversationForClient(conversation, actorRole);
    const io = getIO();
    if (io) {
      io.to(id).to(`user-advisor:${id}`).emit("conversation_cleared", { conversation_id: id });
      io.to(`user:${conversation.session_id}`).emit("conversation_updated", {
        conversation_id: id,
      });
      io.to(`advisor:${conversation.advisor_id}`).emit("conversation_updated", {
        conversation_id: id,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Conversation messages deleted",
      conversation: safeConversation,
    });
  } catch (error) {
    console.error("Clear conversation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to clear conversation",
    });
  }
  },
);

/*
 * POST /request/medical
 */
router.post(
  "/request/medical",
  userConversationAuth,
  async (req: ConversationRequest, res) => {
  try {
    const session_id = req.userSession?.safelink_id;

    if (!session_id) {
      return res.status(401).json({
        success: false,
        message: "Session authentication required",
      });
    }

    if (
      req.body?.session_id !== undefined &&
      req.body.session_id !== session_id
    ) {
      return res.status(403).json({
        success: false,
        message: "session_id does not match the authenticated session",
      });
    }

    const existingConversation = await Conversation.findOne({
      session_id,
      recommendation: null,
      hidden_for_user: { $ne: true },
    }).sort({ created_at: -1 });

    if (existingConversation) {
      const changed = normalizeMessages(existingConversation);

      if (changed) {
        await existingConversation.save();
      }

      return res.status(200).json({
        success: true,
        message: "Existing medical conversation found",
        conversation: sanitizeConversationForClient(existingConversation, "user"),
      });
    }

    const conversation = await createConversationRequest(
      session_id,
      "medical",
      "en",
    );

    return res.status(201).json({
      success: true,
      message: "Medical support conversation created",
      conversation: sanitizeConversationForClient(conversation, "user"),
    });
  } catch (error) {
    console.error("Request medical support error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create medical support conversation",
    });
  }
  },
);

/*
 * POST /request
 */
router.post(
  "/request",
  userConversationAuth,
  async (req: ConversationRequest, res) => {
  try {
    const session_id = req.userSession?.safelink_id;
    const { advisor_type, preferred_language } = req.body ?? {};

    if (!session_id) {
      return res.status(401).json({
        success: false,
        message: "Session authentication required",
      });
    }

    if (
      req.body?.session_id !== undefined &&
      req.body.session_id !== session_id
    ) {
      return res.status(403).json({
        success: false,
        message: "session_id does not match the authenticated session",
      });
    }

    if (!advisor_type || !isSupportedType(advisor_type)) {
      return res.status(400).json({
        success: false,
        message:
          "advisor_type must be medical, legal, or psychological",
      });
    }

    const advisor = await Advisor.findOne({
      type: advisor_type,
      active: true,
    });

    if (!advisor) {
      return res.status(404).json({
        success: false,
        message: `No active ${advisor_type} advisor is available`,
      });
    }

    const validLang =
      preferred_language === "am" ||
      preferred_language === "om" ||
      preferred_language === "ti"
        ? preferred_language
        : "en";

    const conversation = await createConversationRequest(
      session_id,
      advisor_type,
      validLang,
    );

    return res.status(201).json({
      success: true,
      message: `${advisor_type} advisor conversation created`,
      conversation: sanitizeConversationForClient(conversation, "user"),
    });
  } catch (error) {
    console.error("Request advisor error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create advisor conversation",
    });
  }
  },
);

/*
 * GET /pending
 */
router.get("/pending", advisorAuthMiddleware, getMyConversations);

/*
 * GET /session/:session_id
 */
router.get(
  "/session/:session_id",
  userConversationAuth,
  async (req: ConversationRequest, res) => {
  try {
    const session_id = req.userSession?.safelink_id;
    if (!session_id || req.params.session_id !== session_id) {
      return res.status(req.authMode === "unified" ? 403 : 404).json({
        success: false,
        message:
          req.authMode === "unified"
            ? "Forbidden"
            : "No conversation found for this session",
      });
    }

    const conversation = await Conversation.findOne({
      session_id,
      hidden_for_user: { $ne: true },
    }).sort({ created_at: -1 });

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "No conversation found for this session",
      });
    }

    if (normalizeMessages(conversation)) {
      await conversation.save();
    }

    return res.status(200).json({
      success: true,
      conversation: sanitizeConversationForClient(conversation, "user"),
    });
  } catch (error) {
    console.error("Get conversation by session error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load conversation",
    });
  }
  },
);

/*
 * GET /session/:session_id/all
 *
 * Get all conversations belonging to the authenticated survivor session.
 */
router.get(
  "/session/:session_id/all",
  userConversationAuth,
  async (req: ConversationRequest, res) => {
  try {
    const session_id = req.userSession?.safelink_id;
    if (!session_id || req.params.session_id !== session_id) {
      return res.status(req.authMode === "unified" ? 403 : 404).json({
        success: false,
        message:
          req.authMode === "unified"
            ? "Forbidden"
            : "No conversations found for this session",
      });
    }

    const conversations = await Conversation.find({
      session_id,
      hidden_for_user: { $ne: true },
    }).sort({ created_at: -1 });

    for (const conversation of conversations) {
      if (normalizeMessages(conversation)) {
        await conversation.save();
      }
    }

    return res.status(200).json({
      success: true,
      conversations: conversations.map((c) =>
        sanitizeConversationForClient(c, "user"),
      ),
    });
  } catch (error) {
    console.error("Get all conversations by session error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load conversations",
    });
  }
  },
);

/*
 * GET /:id
 */
router.get(
  "/:id",
  participantConversationAuth,
  authorizeParticipantConversation,
  async (req: ConversationRequest, res) => {
  try {
    const conversation = req.authorizedConversation!;
    const actorRole = req.conversationActor!.role;

    if (normalizeMessages(conversation)) {
      await conversation.save();
    }

    return res.status(200).json({
      success: true,
      conversation: sanitizeConversationForClient(conversation, actorRole),
    });
  } catch (error) {
    console.error("Get conversation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load conversation",
    });
  }
  },
);

/*
 * DELETE /:id
 *
 * Permanently deletes an entire survivor conversation, all messages,
 * GridFS audio files, and linked RAG handoff records.
 */
router.delete("/:id", async (req, res) => {
  try {
    const token = extractAuthToken(req);
    const actor = token ? await verifyAndLoadActor(token) : null;
    if (!actor || actor.role !== "survivor") {
      return res.status(401).json({
        success: false,
        message: "Valid survivor authentication is required",
      });
    }

    const { id } = req.params;
    const result = await permanentlyDeleteConversation(id, actor.id);
    if (!result.deleted) {
      return res.status(404).json({
        success: false,
        message: "Conversation not found",
      });
    }

    const io = getIO();
    if (io) {
      io.to(id).to(`user-advisor:${id}`).emit("conversation_deleted", { conversation_id: id });
      io.to(`user:${actor.id}`).emit("conversation_deleted", {
        conversation_id: id,
      });
      if (result.advisorId) {
        io.to(`advisor:${result.advisorId}`).emit("conversation_deleted", {
          conversation_id: id,
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: "Conversation deleted permanently",
      deleted_conversation_id: id,
    });
  } catch (error) {
    console.error("Permanent delete conversation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete conversation",
    });
  }
});

/*
 * POST /:id/message
 *
 * Send a new message.
 *
 * Optional:
 * reply_to - message_id of the message being replied to.
 */
router.post(
  "/:id/message",
  participantConversationAuth,
  authorizeParticipantConversation,
  async (req: ConversationRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const sender = req.conversationActor!.role;
    const { sender: requestedSender, text, urgent, reply_to } = req.body ?? {};

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({
        success: false,
        message: "Message text is required",
      });
    }

    if (
      reply_to !== undefined &&
      reply_to !== null &&
      typeof reply_to !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "reply_to must be a message id",
      });
    }

    if (requestedSender && requestedSender !== sender) {
      return res.status(403).json({
        success: false,
        message: "Forbidden",
      });
    }

    const conversation = req.authorizedConversation!;

    if (conversation.blocked_by_advisor) {
      return res.status(403).json({
        success: false,
        message:
          "This conversation has been restricted by the advisor and reported for administrator review.",
      });
    }

    normalizeMessages(conversation);

    if (reply_to) {
      const originalMessage = conversation.messages.find(
        (message: { message_id: string; deleted: boolean }) =>
          message.message_id === reply_to,
      );

      if (!originalMessage) {
        return res.status(404).json({
          success: false,
          message: "Message being replied to was not found",
        });
      }

      if (originalMessage.deleted) {
        return res.status(400).json({
          success: false,
          message: "Cannot reply to a deleted message",
        });
      }
    }

    const cleanMessageText = text.trim();
    const newMessage = {
      message_id: createMessageId(),
      sender,
      type: "text" as const,
      text: encryptString(cleanMessageText, id),
      timestamp: new Date(),
      edited: false,
      deleted: false,
      deleted_at: null,
      deleted_for_user: false,
      deleted_for_advisor: false,
      seen_at: null,
      reply_to: reply_to ?? null,
    };

    conversation.messages.push(newMessage);
    conversation.encryption_version = "v1";

    if (sender === "user") {
      conversation.hidden_for_advisor = false;
      if (urgent === true) {
        conversation.urgent = true;
      }
    }

    await conversation.save();

    const safeMessage = sanitizeMessageForClient(newMessage, id);
    const io = getIO();
    if (io) {
      io.to(id).to(`user-advisor:${id}`).emit("new_message", {
        conversation_id: id,
        message: safeMessage,
      });
      io.to(`user:${conversation.session_id}`).emit("conversation_updated", {
        conversation_id: id,
        message: safeMessage,
      });
      io.to(`advisor:${conversation.advisor_id}`).emit("conversation_updated", {
        conversation_id: id,
        message: safeMessage,
      });
    }

    return res.status(200).json({
      success: true,
      message: reply_to ? "Reply added" : "Message added",
      conversation: sanitizeConversationForClient(conversation, sender),
    });
  } catch (error) {
    console.error("Add message error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to add message",
    });
  }
  },
);

/*
 * PATCH /:id/message/:messageId
 *
 * Edit a message.
 */
router.patch(
  "/:id/message/:messageId",
  participantConversationAuth,
  authorizeParticipantConversation,
  async (req: ConversationRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const messageId = Array.isArray(req.params.messageId)
      ? req.params.messageId[0]
      : req.params.messageId;
    const { text } = req.body ?? {};
    const sender = req.conversationActor!.role;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({
        success: false,
        message: "Message text is required",
      });
    }

    const conversation = req.authorizedConversation!;

    if (conversation.blocked_by_advisor) {
      return res.status(403).json({
        success: false,
        message:
          "This conversation has been restricted by the advisor and reported for administrator review.",
      });
    }

    normalizeMessages(conversation);

    const message = conversation.messages.find(
      (item: { message_id: string; sender: string; deleted: boolean; type?: string }) =>
        item.message_id === messageId,
    );

    if (!message) {
      return res.status(404).json({
        success: false,
        message: "Message not found",
      });
    }

    if (message.sender !== sender) {
      return res.status(403).json({
        success: false,
        message: "You can only edit your own messages",
      });
    }

    if (message.type === "audio") {
      return res.status(400).json({
        success: false,
        message: "Voice messages cannot be edited",
      });
    }

    if (message.deleted) {
      return res.status(400).json({
        success: false,
        message: "Deleted messages cannot be edited",
      });
    }

    message.text = encryptString(text.trim(), id);
    message.edited = true;

    await conversation.save();

    return res.status(200).json({
      success: true,
      message: "Message edited",
      conversation: sanitizeConversationForClient(conversation, sender),
    });
  } catch (error) {
    console.error("Edit message error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to edit message",
    });
  }
  },
);

/*
 * DELETE /:id/message/:messageId
 *
 * Delete one message ("me" hides it for the caller;
 * "everyone" enforces message ownership, removes stored audio from GridFS, and
 * permanently removes the message record from the database).
 */
router.delete(
  "/:id/message/:messageId",
  participantConversationAuth,
  authorizeParticipantConversation,
  async (req: ConversationRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const messageId = Array.isArray(req.params.messageId)
      ? req.params.messageId[0]
      : req.params.messageId;
    const sender = req.conversationActor!.role;
    const conversation = req.authorizedConversation!;
    const rawDeleteType = req.body?.deleteType ?? req.query?.deleteType;
    const deleteType = rawDeleteType === "me" ? "me" : "everyone";

    normalizeMessages(conversation);

    const message = conversation.messages.find(
      (item: { message_id: string }) => item.message_id === messageId,
    );

    if (!message) {
      return res.status(404).json({
        success: false,
        message: "Message not found",
      });
    }

    if (message.sender !== sender) {
      return res.status(403).json({
        success: false,
        message: "You can only delete your own messages",
      });
    }

    if (deleteType === "me") {
      if (sender === "user") {
        message.deleted_for_user = true;
      } else {
        message.deleted_for_advisor = true;
      }

      await conversation.save();

      return res.status(200).json({
        success: true,
        message: "Message hidden for you",
        conversation: sanitizeConversationForClient(conversation, sender),
      });
    }

    // Delete for everyone: remove stored audio file FIRST; fail if deletion fails.
    if (message.type === "audio" && message.audio?.storage_key) {
      await deleteAudioFile(message.audio.storage_key);
    }

    conversation.messages = conversation.messages.filter(
      (item: { message_id: string }) => item.message_id !== messageId,
    );

    await conversation.save();

    const safeConversation = sanitizeConversationForClient(conversation, sender);
    const io = getIO();
    if (io) {
      io.to(id).to(`user-advisor:${id}`).emit("message_deleted_for_everyone", {
        conversation_id: id,
        message_id: messageId,
      });
      io.to(`user:${conversation.session_id}`).emit("conversation_updated", {
        conversation_id: id,
      });
      io.to(`advisor:${conversation.advisor_id}`).emit("conversation_updated", {
        conversation_id: id,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Message deleted",
      conversation: safeConversation,
    });
  } catch (error) {
    console.error("Delete message error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete message",
    });
  }
  },
);

/*
 * DELETE /:id/messages/bulk
 *
 * Permanently delete multiple owned messages (and remove any stored audio files).
 */
router.delete(
  "/:id/messages/bulk",
  participantConversationAuth,
  authorizeParticipantConversation,
  async (req: ConversationRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { message_ids } = req.body ?? {};
    const sender = req.conversationActor!.role;

    if (!Array.isArray(message_ids) || message_ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: "message_ids must be a non-empty array",
      });
    }

    if (!message_ids.every((messageId: unknown) => typeof messageId === "string")) {
      return res.status(400).json({
        success: false,
        message: "message_ids must contain only message IDs",
      });
    }

    const conversation = req.authorizedConversation!;

    normalizeMessages(conversation);

    const ids = new Set(message_ids);
    const selectedMessages = conversation.messages.filter(
      (message: { message_id: string }) => ids.has(message.message_id),
    );
    if (
      selectedMessages.length !== ids.size ||
      selectedMessages.some(
        (message: { sender: string }) => message.sender !== sender,
      )
    ) {
      return res.status(403).json({
        success: false,
        message: "Only messages authored by the authenticated participant can be deleted",
      });
    }

    await deleteAudioFilesForMessages(selectedMessages);

    conversation.messages = conversation.messages.filter(
      (message: { message_id: string }) => !ids.has(message.message_id),
    );

    await conversation.save();

    const safeConversation = sanitizeConversationForClient(conversation, sender);
    const io = getIO();
    if (io) {
      for (const messageId of ids) {
        io.to(id).to(`user-advisor:${id}`).emit("message_deleted_for_everyone", {
          conversation_id: id,
          message_id: messageId,
        });
      }
    }

    return res.status(200).json({
      success: true,
      message: "Selected messages deleted",
      conversation: safeConversation,
    });
  } catch (error) {
    console.error("Bulk delete messages error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete selected messages",
    });
  }
  },
);

/*
 * DELETE /chats/bulk
 *
 * Soft-hide multiple conversations from the advisor.
 * If any conversation is now hidden on BOTH sides, delete its audio files.
 */
router.delete("/chats/bulk", advisorAuthMiddleware, async (req: AdvisorRequest, res) => {
  try {
    const { conversation_ids } = req.body ?? {};
    const advisor_id = req.advisor?.advisor_id;

    if (!advisor_id) {
      return res.status(401).json({
        success: false,
        message: "Advisor authentication required",
      });
    }

    if (!Array.isArray(conversation_ids) || conversation_ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: "conversation_ids must be a non-empty array",
      });
    }

    if (!conversation_ids.every((id: unknown) => typeof id === "string")) {
      return res.status(400).json({
        success: false,
        message: "conversation_ids must contain only conversation IDs",
      });
    }

    const conversations = await Conversation.find({
      conversation_id: { $in: conversation_ids },
      advisor_id,
    });

    for (const convo of conversations) {
      if (convo.hidden_for_user) {
        await deleteAudioFilesForMessages(convo.messages);
        convo.messages.forEach((msg: any) => {
          if (msg.type === "audio") {
            msg.audio = undefined;
          }
        });
        convo.hidden_for_advisor = true;
        await convo.save();
      }
    }

    const result = await Conversation.updateMany(
      {
        conversation_id: { $in: conversation_ids },
        advisor_id,
        hidden_for_advisor: { $ne: true },
      },
      {
        $set: {
          hidden_for_advisor: true,
        },
      },
    );

    return res.status(200).json({
      success: true,
      message: "Selected chats deleted for advisor",
      deleted_count: result.modifiedCount,
    });
  } catch (error) {
    console.error("Bulk delete chats error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to delete selected chats",
    });
  }
});

/*
 * DELETE /:id/advisor
 *
 * Hide a conversation from the advisor's conversation list.
 * If the user has also hidden it, remove its audio files too.
 */
router.delete(
  "/:id/advisor",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  async (req: ConversationRequest, res) => {
  try {
    const conversation = req.authorizedConversation!;

    if (conversation.hidden_for_user) {
      await deleteAudioFilesForMessages(conversation.messages);
      conversation.messages.forEach((msg: any) => {
        if (msg.type === "audio") {
          msg.audio = undefined;
        }
      });
    }

    conversation.hidden_for_advisor = true;

    await conversation.save();

    return res.status(200).json({
      success: true,
      message: "Conversation removed from advisor list",
      conversation: sanitizeConversationForClient(conversation, "advisor"),
    });
  } catch (error) {
    console.error("Delete advisor conversation error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to remove conversation from advisor list",
    });
  }
  },
);

/*
 * POST /:id/recommend
 */
router.post(
  "/:id/recommend",
  advisorAuthMiddleware,
  authorizeAdvisorConversation,
  async (req: ConversationRequest, res) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { facility_id, facility_name, location, contact, notes } = req.body ?? {};

    if (!facility_id || !facility_name || !location || !contact || !notes) {
      return res.status(400).json({
        success: false,
        message:
          "facility_id, facility_name, location, contact and notes are required",
      });
    }

    const conversation = req.authorizedConversation!;

    conversation.recommendation = encryptRecommendation(
      {
        facility_id,
        facility_name,
        location,
        contact,
        notes,
      },
      id,
    );

    await conversation.save();

    return res.status(200).json({
      success: true,
      message: "Facility recommendation saved",
      conversation: sanitizeConversationForClient(conversation, "advisor"),
    });
  } catch (error) {
    console.error("Recommend facility error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to save facility recommendation",
    });
  }
  },
);

/*
 * PATCH /:id/seen
 *
 * Marks every message from the OTHER party as seen (read receipt).
 */
router.patch(
  "/:id/seen",
  participantConversationAuth,
  authorizeParticipantConversation,
  async (req: ConversationRequest, res) => {
  try {
    const viewer = req.conversationActor!.role;
    const conversation = req.authorizedConversation!;

    normalizeMessages(conversation);

    const otherSender = viewer === "advisor" ? "user" : "advisor";

    const now = new Date();

    conversation.messages.forEach(
      (message: { sender: "user" | "advisor"; seen_at?: Date | null }) => {
        if (message.sender === otherSender && !message.seen_at) {
          message.seen_at = now;
        }
      },
    );

    await conversation.save();

    return res.status(200).json({
      success: true,
      message: "Messages marked as seen",
      conversation: sanitizeConversationForClient(conversation, viewer),
    });
  } catch (error) {
    console.error("Mark seen error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to mark messages as seen",
    });
  }
  },
);

export default router;
