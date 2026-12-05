import "dotenv/config";
import dns from "node:dns";
import http from "http";
import { Server } from "socket.io";

import app from "./app";
import connectDB from "./config/db";
import { isAllowedFrontendOrigin } from "./config/allowedOrigins";
import facilitiesRouter from "./routes/facilities";
import { registerSocketHandlers } from "./socketHandlers";
import { setIO } from "./socket/ioInstance";
import { parseCookies, verifyAndLoadActor, type AuthenticatedActor } from "./middleware/authMiddleware";
import {
  SESSION_COOKIE_NAME,
  verifyUserSessionToken,
} from "./middleware/sessionAuthMiddleware";
import { Report } from "./models/Report";
import {
  deleteAudioFile,
  deleteAudioFilesForMessages,
  sanitizeMessageForClient,
} from "./services/audioStorageService";
import {
  assertEncryptionConfigured,
  encryptString,
} from "./services/crypto/encryptionService";
import Conversation from "./models/Conversation";
import AdminAdvisorConversation from "./models/AdminAdvisorConversation";
import { ensureDefaultPlansSeeded } from "./services/org/planService";
import { startOrgAggregateScheduler } from "./jobs/orgAggregateJob";

dns.setServers(["8.8.8.8"]);

const PORT = process.env.PORT || 5000;

app.use("/api/facilities", facilitiesRouter);

const httpServer = http.createServer(app);

const configuredSocketOrigins = (
  process.env.CORS_ORIGINS ||
  process.env.FRONTEND_URL ||
  ""
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (
        isAllowedFrontendOrigin(origin) ||
        configuredSocketOrigins.includes(origin) ||
        (!process.env.FRONTEND_ORIGINS && process.env.NODE_ENV !== "production")
      ) {
        callback(null, true);
        return;
      }
      callback(new Error("Socket origin is not allowed."));
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE"],
  },
});

const normalizeHandshakeRole = (role: unknown): string => {
  if (role === "user") return "survivor";
  return typeof role === "string" ? role.trim() : "";
};

io.use(async (socket, next) => {
  try {
    const authToken =
      typeof socket.handshake.auth?.token === "string"
        ? socket.handshake.auth.token.trim()
        : "";
    const requestedRole = normalizeHandshakeRole(socket.handshake.auth?.role);
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = authToken || cookies.safelink_auth || "";

    if (token) {
      const actor = await verifyAndLoadActor(token);
      if (!actor || (requestedRole && actor.role !== requestedRole)) {
        next(new Error("Unauthorized"));
        return;
      }
      (socket.data as { actor?: unknown }).actor = actor;
      next();
      return;
    }

    const legacySessionToken = cookies[SESSION_COOKIE_NAME] || "";
    if (legacySessionToken) {
      const result = await verifyUserSessionToken(legacySessionToken);
      if (
        !result.payload ||
        (requestedRole && requestedRole !== "survivor")
      ) {
        next(new Error("Unauthorized"));
        return;
      }
      (socket.data as { actor?: unknown }).actor = {
        id: result.payload.safelink_id,
        role: "survivor",
        token_version: result.payload.token_version,
      };
      next();
      return;
    }

    next(new Error("Unauthorized"));
  } catch {
    next(new Error("Unauthorized"));
  }
});

setIO(io);

io.on("connection", (socket) => {
  console.log("Socket connected:", socket.id);

  // ============================================
  // JOIN CONVERSATION / PARTICIPANT ROOMS
  // ============================================
  socket.on("join_conversation", async (payload) => {
    const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
    const conversation_id =
      typeof payload === "string"
        ? payload
        : payload && typeof payload.conversation_id === "string"
          ? payload.conversation_id
          : "";
    if (!actor || !conversation_id) return;

    const [userConvo, adminConvo] = await Promise.all([
      Conversation.findOne({ conversation_id })
        .select("session_id advisor_id")
        .lean(),
      AdminAdvisorConversation.findOne({ conversation_id })
        .select("admin_id advisor_id")
        .lean(),
    ]);

    const authorized =
      (userConvo &&
        ((actor.role === "survivor" && userConvo.session_id === actor.id) ||
          (actor.role === "advisor" && userConvo.advisor_id === actor.id))) ||
      (adminConvo &&
        ((actor.role === "admin" && adminConvo.admin_id === actor.id) ||
          (actor.role === "advisor" && adminConvo.advisor_id === actor.id)));

    if (!authorized) return;

    socket.join(conversation_id);
  });

  socket.on("join_session", (sessionId) => {
    const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
    if (
      actor?.role === "survivor" &&
      typeof sessionId === "string" &&
      sessionId.trim() === actor.id
    ) {
      socket.join(`user:${actor.id}`);
    }
  });

  socket.on("join_advisor", (advisorId) => {
    const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
    if (
      actor?.role === "advisor" &&
      typeof advisorId === "string" &&
      advisorId.trim() === actor.id
    ) {
      socket.join(`advisor:${actor.id}`);
    }
  });

  // ============================================
  // ISOLATED GBV REPORT ROOMS (SURVIVOR & ASSIGNED REVIEWER ONLY)
  // ============================================
  socket.on("join_report", async (reportId: unknown) => {
    try {
      const actor = (socket.data as { actor?: AuthenticatedActor }).actor;
      if (!actor || typeof reportId !== "string" || !reportId.trim()) {
        return;
      }
      if (actor.role !== "survivor" && actor.role !== "reviewer") {
        return;
      }

      const trimmedId = reportId.trim();
      const report = await Report.findOne({ report_id: trimmedId })
        .select("safelink_id assigned_reviewer_id")
        .lean();
      if (!report) return;

      const allowed =
        (actor.role === "survivor" && report.safelink_id === actor.id) ||
        (actor.role === "reviewer" && report.assigned_reviewer_id === actor.id);

      if (allowed) {
        socket.join(`report:${trimmedId}`);
      }
    } catch {
      // Ignore unauthorized or failed report room join
    }
  });

  socket.on("leave_report", (reportId: unknown) => {
    if (typeof reportId === "string" && reportId.trim()) {
      socket.leave(`report:${reportId.trim()}`);
    }
  });

  socket.on("join_reviewer_workspace", () => {
    const actor = (socket.data as { actor?: AuthenticatedActor }).actor;
    if (actor && actor.role === "reviewer") {
      socket.join(`reviewer:${actor.id}`);
      socket.join("reviewers:queue");
    }
  });

  // ============================================
  // SEND MESSAGE
  // ============================================
  socket.on("send_message", async (data) => {
    try {
      const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
      if (
        !actor ||
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !data ||
        !data.conversation_id ||
        !data.text?.trim()
      ) {
        socket.emit("message_error", {
          message: "Unauthorized or invalid message data.",
        });
        return;
      }

      const sender: "admin" | "advisor" =
        actor.role === "admin" ? "admin" : "advisor";

      const conversation = await AdminAdvisorConversation.findOne({
        conversation_id: data.conversation_id,
        ...(sender === "admin"
          ? { admin_id: actor.id }
          : { advisor_id: actor.id }),
      });

      if (!conversation) {
        socket.emit("message_error", {
          message: "Conversation not found.",
        });
        return;
      }

      const message = {
        message_id: crypto.randomUUID(),
        sender,
        type: "text" as const,
        text: encryptString(data.text.trim(), data.conversation_id),
        timestamp: new Date(),
        ...(data.reply_to
          ? {
              replyTo: {
                message_id: data.reply_to.message_id,
                text: data.reply_to.text
                  ? encryptString(String(data.reply_to.text), data.conversation_id)
                  : "",
                sender: data.reply_to.sender,
              },
            }
          : {}),

        edited: false,
        deleted: false,

        deletedForAdmin: false,
        deletedForAdvisor: false,
        deletedForEveryone: false,

        deliveredAt: new Date(),
      };

      conversation.messages.push(message);
      conversation.encryption_version = "v1";

      // A new message makes the conversation visible again
      // for both sides.
      conversation.deletedForAdmin = false;
      conversation.deletedForAdvisor = false;

      await conversation.save();

      io.to(data.conversation_id).emit("new_message", {
        conversation_id: data.conversation_id,
        message: sanitizeMessageForClient(message, data.conversation_id),
      });
    } catch (error) {
      console.error("Send message error:", error);

      socket.emit("message_error", {
        message: "Failed to send message.",
      });
    }
  });

  // ============================================
  // EDIT MESSAGE
  // ============================================
  socket.on("edit_message", async (data) => {
    try {
      const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
      if (
        !actor ||
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !data ||
        !data.conversation_id ||
        !data.message_id ||
        !data.text?.trim()
      ) {
        socket.emit("message_error", {
          message: "Unauthorized or invalid edit data.",
        });
        return;
      }

      const sender = actor.role;

      const conversation = await AdminAdvisorConversation.findOne({
        conversation_id: data.conversation_id,
        ...(sender === "admin"
          ? { admin_id: actor.id }
          : { advisor_id: actor.id }),
      });

      if (!conversation) {
        socket.emit("message_error", {
          message: "Conversation not found.",
        });
        return;
      }

      const message = conversation.messages.find(
        (msg) => msg.message_id === data.message_id,
      );

      if (!message) {
        socket.emit("message_error", {
          message: "Message not found.",
        });
        return;
      }

      // Only the original sender can edit their own message.
      if (message.sender !== sender) {
        socket.emit("message_error", {
          message: "You can only edit your own messages.",
        });
        return;
      }

      // Voice messages cannot be edited.
      if (message.type === "audio") {
        socket.emit("message_error", {
          message: "Voice messages cannot be edited.",
        });
        return;
      }

      // A message deleted for everyone cannot be edited.
      if (message.deleted || message.deletedForEveryone) {
        socket.emit("message_error", {
          message: "Deleted messages cannot be edited.",
        });
        return;
      }

      message.text = encryptString(data.text.trim(), data.conversation_id);
      message.edited = true;

      await conversation.save();

      io.to(data.conversation_id).emit("message_edited", {
        conversation_id: data.conversation_id,
        message: sanitizeMessageForClient(message, data.conversation_id),
      });
    } catch (error) {
      console.error("Edit message error:", error);

      socket.emit("message_error", {
        message: "Failed to edit message.",
      });
    }
  });

  // ============================================
  // DELETE MESSAGE
  //
  // deleteType:
  // "me"       -> Delete only for the current user
  // "everyone" -> Delete for both users
  // ============================================
  socket.on("delete_message", async (data) => {
    try {
      const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
      if (
        !actor ||
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !data ||
        !data.conversation_id ||
        !data.message_id ||
        !data.deleteType
      ) {
        socket.emit("message_error", {
          message: "Unauthorized or invalid delete data.",
        });
        return;
      }

      const sender = actor.role;

      if (data.deleteType !== "me" && data.deleteType !== "everyone") {
        socket.emit("message_error", {
          message: "Invalid delete type.",
        });
        return;
      }

      const conversation = await AdminAdvisorConversation.findOne({
        conversation_id: data.conversation_id,
        ...(sender === "admin"
          ? { admin_id: actor.id }
          : { advisor_id: actor.id }),
      });

      if (!conversation) {
        socket.emit("message_error", {
          message: "Conversation not found.",
        });
        return;
      }

      const message = conversation.messages.find(
        (msg) => msg.message_id === data.message_id,
      );

      if (!message) {
        socket.emit("message_error", {
          message: "Message not found.",
        });
        return;
      }

      // Only the original sender can delete their own message.
      if (message.sender !== sender) {
        socket.emit("message_error", {
          message: "You can only delete your own messages.",
        });
        return;
      }

      // ==========================================
      // DELETE FOR ME
      // ==========================================
      if (data.deleteType === "me") {
        if (sender === "admin") {
          message.deletedForAdmin = true;
        }

        if (sender === "advisor") {
          message.deletedForAdvisor = true;
        }

        await conversation.save();

        // Only the user who requested "Delete for me"
        // receives this event.
        socket.emit("message_deleted_for_me", {
          conversation_id: data.conversation_id,
          message_id: data.message_id,
        });

        return;
      }

      // ==========================================
      // DELETE FOR EVERYONE
      // ==========================================
      if (data.deleteType === "everyone") {
        if (message.type === "audio" && message.audio?.storage_key) {
          try {
            await deleteAudioFile(message.audio.storage_key);
          } catch {
            socket.emit("message_error", {
              message: "Failed to delete voice message from storage.",
            });
            return;
          }
        }

        conversation.messages = conversation.messages.filter(
          (msg) => msg.message_id !== data.message_id,
        );

        await conversation.save();

        // Both admin and advisor receive the event.
        io.to(data.conversation_id).emit("message_deleted_for_everyone", {
          conversation_id: data.conversation_id,
          message_id: data.message_id,
        });

        return;
      }
    } catch (error) {
      console.error("Delete message error:", error);

      socket.emit("message_error", {
        message: "Failed to delete message.",
      });
    }
  });

  // ============================================
  // DELETE / HIDE WHOLE CONVERSATION
  // ============================================
  socket.on("delete_conversation", async (data) => {
    try {
      const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
      if (
        !actor ||
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !data ||
        !data.conversation_id
      ) {
        socket.emit("message_error", {
          message: "Unauthorized or invalid conversation delete data.",
        });
        return;
      }

      const sender = actor.role;

      const conversation = await AdminAdvisorConversation.findOne({
        conversation_id: data.conversation_id,
        ...(sender === "admin"
          ? { admin_id: actor.id }
          : { advisor_id: actor.id }),
      });

      if (!conversation) {
        socket.emit("message_error", {
          message: "Conversation not found.",
        });
        return;
      }

      // IMPORTANT:
      // We DO NOT delete the MongoDB document.

      if (sender === "admin") {
        conversation.deletedForAdmin = true;
      }

      if (sender === "advisor") {
        conversation.deletedForAdvisor = true;
      }

      if (conversation.deletedForAdmin && conversation.deletedForAdvisor) {
        try {
          await deleteAudioFilesForMessages(conversation.messages);
          conversation.messages.forEach((msg) => {
            if (msg.type === "audio") {
              msg.audio = undefined;
            }
          });
        } catch {
          socket.emit("message_error", {
            message: "Failed to remove conversation audio files.",
          });
          return;
        }
      }

      await conversation.save();

      socket.emit("conversation_deleted", {
        conversation_id: data.conversation_id,
        deletedFor: sender,
      });
    } catch (error) {
      console.error("Delete conversation error:", error);

      socket.emit("message_error", {
        message: "Failed to delete conversation.",
      });
    }
  });

  // ============================================
  // MESSAGE DELIVERED
  // ============================================
  socket.on("mark_message_delivered", async (data) => {
    try {
      const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
      if (
        !actor ||
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !data ||
        !data.conversation_id ||
        !data.message_id
      ) {
        return;
      }

      const conversation = await AdminAdvisorConversation.findOne({
        conversation_id: data.conversation_id,
        ...(actor.role === "admin"
          ? { admin_id: actor.id }
          : { advisor_id: actor.id }),
      });

      if (!conversation) return;

      const message = conversation.messages.find(
        (msg) => msg.message_id === data.message_id,
      );

      if (!message || message.sender === actor.role) return;

      if (!message.deliveredAt) {
        message.deliveredAt = new Date();

        await conversation.save();
      }

      io.to(data.conversation_id).emit("message_delivered", {
        conversation_id: data.conversation_id,
        message_id: data.message_id,
        deliveredAt: message.deliveredAt,
      });
    } catch (error) {
      console.error("Mark message delivered error:", error);
    }
  });

  // ============================================
  // MESSAGE READ
  // ============================================
  socket.on("mark_message_read", async (data) => {
    try {
      const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
      if (
        !actor ||
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !data ||
        !data.conversation_id ||
        !data.message_id
      ) {
        return;
      }

      const conversation = await AdminAdvisorConversation.findOne({
        conversation_id: data.conversation_id,
        ...(actor.role === "admin"
          ? { admin_id: actor.id }
          : { advisor_id: actor.id }),
      });

      if (!conversation) return;

      const message = conversation.messages.find(
        (msg) => msg.message_id === data.message_id,
      );

      if (!message || message.sender === actor.role) return;

      if (!message.readAt) {
        message.readAt = new Date();

        await conversation.save();
      }

      io.to(data.conversation_id).emit("message_read", {
        conversation_id: data.conversation_id,
        message_id: data.message_id,
        readAt: message.readAt,
      });
    } catch (error) {
      console.error("Mark message read error:", error);
    }
  });

  // ============================================
  // TYPING INDICATOR
  // ============================================
  socket.on("user_typing", async (data) => {
    try {
      const actor = (socket.data as { actor?: { id: string; role: string } }).actor;
      if (
        !actor ||
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !data ||
        typeof data.conversation_id !== "string"
      ) {
        return;
      }

      const conversation = await AdminAdvisorConversation.findOne({
        conversation_id: data.conversation_id,
        ...(actor.role === "admin"
          ? { admin_id: actor.id }
          : { advisor_id: actor.id }),
      })
        .select("conversation_id")
        .lean();

      if (!conversation) return;

      socket.to(data.conversation_id).emit("user_typing", {
        conversation_id: data.conversation_id,
        sender: actor.role,
        isTyping: data.isTyping === true,
      });
    } catch {
      // Ignore typing indicator errors
    }
  });

  // ============================================
  // DISCONNECT
  // ============================================
  socket.on("disconnect", () => {
    console.log("Socket disconnected:", socket.id);
  });
});

registerSocketHandlers(io, {
  registerAuthMiddleware: false,
  registerAdminAdvisor: false,
});

const startServer = async () => {
  try {
    if (!process.env.JWT_SECRET?.trim()) {
      throw new Error("JWT_SECRET is not configured. Set JWT_SECRET in .env.");
    }
    assertEncryptionConfigured();

    await connectDB();
    await ensureDefaultPlansSeeded();
    startOrgAggregateScheduler();

    httpServer.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
      console.log("Socket.IO server is ready");
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
