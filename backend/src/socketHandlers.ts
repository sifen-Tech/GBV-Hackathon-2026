import crypto from "crypto";
import jwt from "jsonwebtoken";
import type { Server, Socket } from "socket.io";
import { Admin } from "./models/Admin";
import AdminAdvisorConversation, {
  IAdminAdvisorMessage,
} from "./models/AdminAdvisorConversation";
import Advisor from "./models/Advisor";
import Conversation, { IMessage } from "./models/Conversation";
import { isAllowedFrontendOrigin } from "./config/allowedOrigins";
import {
  AUTH_COOKIE_NAME,
} from "./middleware/authMiddleware";
import {
  SESSION_COOKIE_NAME,
  verifyUserSessionToken,
} from "./middleware/sessionAuthMiddleware";
import { Session } from "./models/Session";

type SocketActor =
  | { role: "user"; safelink_id: string }
  | { role: "advisor"; advisor_id: string }
  | { role: "admin"; admin_id: string };

type SocketData = Record<string, unknown> & {
  actor?: SocketActor;
  handlerActor?: SocketActor;
};
type AuthenticatedSocket = Socket & { data: SocketData };

const userRoom = (conversationId: string): string =>
  `user-advisor:${conversationId}`;
const adminRoom = (conversationId: string): string =>
  `admin-advisor:${conversationId}`;

const getCookie = (cookieHeader: string | undefined, name: string): string | null => {
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;

    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }

  return null;
};

const isSocketOriginAllowed = (origin: string | undefined): boolean => {
  if (!origin) return false;
  if (process.env.FRONTEND_ORIGINS) {
    return isAllowedFrontendOrigin(origin);
  }
  const configuredOrigins = (
    process.env.CORS_ORIGINS ||
    process.env.FRONTEND_URL ||
    ""
  )
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (configuredOrigins.includes(origin)) {
    return true;
  }
  return process.env.NODE_ENV !== "production";
};

const normalizeSocketRole = (role: unknown): string | undefined => {
  if (role === "survivor") return "user";
  return typeof role === "string" ? role : undefined;
};

const authenticateSocket = async (
  socket: AuthenticatedSocket,
): Promise<SocketActor | null> => {
  const origin = socket.handshake.headers.origin;
  if (!isSocketOriginAllowed(origin)) return null;

  const auth = socket.handshake.auth as
    | { token?: unknown; role?: unknown }
    | undefined;
  const authToken = typeof auth?.token === "string" ? auth.token.trim() : "";
  const cookieToken =
    getCookie(socket.handshake.headers.cookie, AUTH_COOKIE_NAME) ?? "";
  const token = authToken || cookieToken;

  if (auth?.role !== undefined && !token) return null;
  if (token) {
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) return null;

    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, jwtSecret, {
        algorithms: ["HS256"],
      }) as jwt.JwtPayload;
    } catch {
      return null;
    }

    if (
      auth?.role !== undefined &&
      normalizeSocketRole(auth.role) !== normalizeSocketRole(payload.role)
    ) {
      return null;
    }

    if (payload.role === "advisor" && typeof payload.advisor_id === "string") {
      const advisor = await Advisor.findOne({
        advisor_id: payload.advisor_id,
      }).select("advisor_id active token_version");

      if (
        !advisor ||
        !advisor.active ||
        (payload.token_version ?? 0) !== (advisor.token_version ?? 0)
      ) {
        return null;
      }

      return { role: "advisor", advisor_id: payload.advisor_id };
    }

    if (
      payload.role === "admin" &&
      typeof payload.admin_id === "string" &&
      Number.isInteger(payload.token_version)
    ) {
      const admin = await Admin.findOne({ admin_id: payload.admin_id });
      if (!admin || payload.token_version !== admin.token_version) return null;

      return { role: "admin", admin_id: payload.admin_id };
    }

    if (payload.role === "survivor" || payload.role === "user") {
      const safelinkId =
        typeof payload.safelink_id === "string"
          ? payload.safelink_id
          : typeof payload.id === "string"
            ? payload.id
            : typeof payload.sub === "string"
              ? payload.sub
              : "";
      if (!safelinkId) return null;

      const session = await Session.findOne({
        safelink_id: safelinkId,
      }).select("safelink_id token_version revoked_at expires_at");

      if (
        !session ||
        session.revoked_at ||
        (session.expires_at instanceof Date &&
          Number.isFinite(session.expires_at.getTime()) &&
          session.expires_at.getTime() <= Date.now()) ||
        (payload.token_version ?? 0) !== (session.token_version ?? 0)
      ) {
        return null;
      }

      return { role: "user", safelink_id: safelinkId };
    }

    return null;
  }

  const sessionToken = getCookie(
    socket.handshake.headers.cookie,
    SESSION_COOKIE_NAME,
  );
  if (!sessionToken) return null;

  const result = await verifyUserSessionToken(sessionToken);
  if (!result.payload) return null;

  return { role: "user", safelink_id: result.payload.safelink_id };
};

const currentActor = async (
  socket: AuthenticatedSocket,
): Promise<SocketActor | null> => {
  try {
    const actor = await authenticateSocket(socket);
    if (actor) {
      socket.data.handlerActor = actor;
      return actor;
    }
  } catch (error) {
    console.error("Socket authentication error:", error);
  }

  socket.emit("message_error", { message: "Socket authentication required." });
  socket.disconnect(true);
  return null;
};

const getAdminAdvisorConversation = async (
  actor: SocketActor,
  conversationId: string,
) => {
  if (actor.role === "admin") {
    return AdminAdvisorConversation.findOne({
      conversation_id: conversationId,
      admin_id: actor.admin_id,
    });
  }
  if (actor.role === "advisor") {
    return AdminAdvisorConversation.findOne({
      conversation_id: conversationId,
      advisor_id: actor.advisor_id,
    });
  }
  return null;
};

const getUserAdvisorConversation = async (
  actor: SocketActor,
  conversationId: string,
) => {
  if (actor.role === "user") {
    return Conversation.findOne({
      conversation_id: conversationId,
      session_id: actor.safelink_id,
      hidden_for_user: { $ne: true },
    });
  }
  if (actor.role === "advisor") {
    return Conversation.findOne({
      conversation_id: conversationId,
      advisor_id: actor.advisor_id,
      hidden_for_advisor: { $ne: true },
    });
  }
  return null;
};

const isRecord = (value: unknown): value is Record<string, any> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

const sendToConversationSockets = async (
  sockets: Set<AuthenticatedSocket>,
  family: "admin-advisor" | "user-advisor",
  conversationId: string,
  event: string,
  payload: unknown,
): Promise<void> => {
  const room = family === "admin-advisor"
    ? adminRoom(conversationId)
    : userRoom(conversationId);

  await Promise.all(
    [...sockets].map(async (socket) => {
      if (!socket.rooms.has(room)) return;

      let actor: SocketActor | null = null;
      try {
        actor = await authenticateSocket(socket);
      } catch (error) {
        console.error("Socket recipient authentication error:", error);
      }

      if (!actor) {
        socket.disconnect(true);
        return;
      }

      let conversation = null;
      try {
        conversation =
          family === "admin-advisor"
            ? await getAdminAdvisorConversation(actor, conversationId)
            : await getUserAdvisorConversation(actor, conversationId);
      } catch (error) {
        console.error("Socket recipient authorization error:", error);
        await socket.leave(room);
        return;
      }
      if (!conversation) {
        await socket.leave(room);
        return;
      }

      if (
        family === "admin-advisor" &&
        ((actor.role === "admin" && conversation.deletedForAdmin) ||
          (actor.role === "advisor" && conversation.deletedForAdvisor))
      ) {
        await socket.leave(room);
        return;
      }

      socket.emit(event, payload);
    }),
  );
};

const isSameActor = (left: SocketActor, right: SocketActor): boolean => {
  if (left.role !== right.role) return false;
  if (left.role === "user" && right.role === "user") {
    return left.safelink_id === right.safelink_id;
  }
  if (left.role === "advisor" && right.role === "advisor") {
    return left.advisor_id === right.advisor_id;
  }
  return (
    left.role === "admin" &&
    right.role === "admin" &&
    left.admin_id === right.admin_id
  );
};

const notifyActorAndLeaveRoom = async (
  sockets: Set<AuthenticatedSocket>,
  family: "admin-advisor" | "user-advisor",
  conversationId: string,
  actor: SocketActor,
  event: string,
  payload: unknown,
): Promise<void> => {
  const room = family === "admin-advisor"
    ? adminRoom(conversationId)
    : userRoom(conversationId);

  await Promise.all(
    [...sockets].map(async (socket) => {
      if (!socket.rooms.has(room)) return;
      let memberActor: SocketActor | null = null;
      try {
        memberActor = await authenticateSocket(socket);
      } catch (error) {
        console.error("Socket room member authentication error:", error);
      }

      if (!memberActor) {
        socket.disconnect(true);
        return;
      }
      if (isSameActor(memberActor, actor)) {
        socket.emit(event, payload);
        await socket.leave(room);
      }
    }),
  );
};

const emitError = (socket: AuthenticatedSocket, message: string): void => {
  socket.emit("message_error", { message });
};

const registerAdminAdvisorEvents = (
  socket: AuthenticatedSocket,
  connectedSockets: Set<AuthenticatedSocket>,
): void => {
  socket.on("join_conversation", async (conversationId: unknown) => {
    const actor = await currentActor(socket);
    if (!actor) return;
    if (
      (actor.role !== "admin" && actor.role !== "advisor") ||
      typeof conversationId !== "string" ||
      !conversationId.trim()
    ) {
      emitError(socket, "Conversation access denied.");
      return;
    }

    const conversation = await getAdminAdvisorConversation(actor, conversationId);
    if (!conversation) {
      emitError(socket, "Conversation not found.");
      return;
    }

    await socket.join(adminRoom(conversationId));
  });

  socket.on("send_message", async (data: unknown) => {
    try {
      const actor = await currentActor(socket);
      if (!actor) return;
      if (
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !isRecord(data) ||
        typeof data.conversation_id !== "string" ||
        !isText(data.text)
      ) {
        emitError(socket, "Invalid message data.");
        return;
      }

      const conversation = await getAdminAdvisorConversation(
        actor,
        data.conversation_id,
      );
      if (!conversation) {
        emitError(socket, "Conversation not found.");
        return;
      }

      let replyTo: { message_id: string; text: string; sender: "admin" | "advisor" } | undefined;
      if (isRecord(data.reply_to) && typeof data.reply_to.message_id === "string") {
        const replyMessage = conversation.messages.find(
          (message) => message.message_id === data.reply_to.message_id,
        );
        if (replyMessage && !replyMessage.deletedForEveryone && !replyMessage.deleted) {
          replyTo = {
            message_id: replyMessage.message_id,
            text: replyMessage.text,
            sender: replyMessage.sender,
          };
        }
      }

      const message = {
        message_id: crypto.randomUUID(),
        sender: actor.role,
        text: data.text.trim(),
        timestamp: new Date(),
        ...(replyTo ? { replyTo } : {}),
        edited: false,
        deleted: false,
        deletedForAdmin: false,
        deletedForAdvisor: false,
        deletedForEveryone: false,
        deliveredAt: new Date(),
      };

      conversation.messages.push(message);
      conversation.deletedForAdmin = false;
      conversation.deletedForAdvisor = false;
      await conversation.save();

      await sendToConversationSockets(
        connectedSockets,
        "admin-advisor",
        data.conversation_id,
        "new_message",
        {
        conversation_id: data.conversation_id,
        message,
        },
      );
    } catch (error) {
      console.error("Send message error:", error);
      emitError(socket, "Failed to send message.");
    }
  });

  socket.on("edit_message", async (data: unknown) => {
    try {
      const actor = await currentActor(socket);
      if (!actor) return;
      if (
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !isRecord(data) ||
        typeof data.conversation_id !== "string" ||
        typeof data.message_id !== "string" ||
        !isText(data.text)
      ) {
        emitError(socket, "Invalid edit data.");
        return;
      }

      const conversation = await getAdminAdvisorConversation(
        actor,
        data.conversation_id,
      );
      if (!conversation) {
        emitError(socket, "Conversation not found.");
        return;
      }
      const message = conversation.messages.find(
        (item: IAdminAdvisorMessage) =>
          item.message_id === data.message_id,
      );
      if (!message) {
        emitError(socket, "Message not found.");
        return;
      }
      if (message.sender !== actor.role) {
        emitError(socket, "You can only edit your own messages.");
        return;
      }
      if (message.deleted || message.deletedForEveryone) {
        emitError(socket, "Deleted messages cannot be edited.");
        return;
      }

      message.text = data.text.trim();
      message.edited = true;
      await conversation.save();
      await sendToConversationSockets(
        connectedSockets,
        "admin-advisor",
        data.conversation_id,
        "message_edited",
        {
        conversation_id: data.conversation_id,
        message,
        },
      );
    } catch (error) {
      console.error("Edit message error:", error);
      emitError(socket, "Failed to edit message.");
    }
  });

  socket.on("delete_message", async (data: unknown) => {
    try {
      const actor = await currentActor(socket);
      if (!actor) return;
      if (
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !isRecord(data) ||
        typeof data.conversation_id !== "string" ||
        typeof data.message_id !== "string" ||
        (data.deleteType !== "me" && data.deleteType !== "everyone")
      ) {
        emitError(socket, "Invalid delete data.");
        return;
      }

      const conversation = await getAdminAdvisorConversation(
        actor,
        data.conversation_id,
      );
      if (!conversation) {
        emitError(socket, "Conversation not found.");
        return;
      }
      const message = conversation.messages.find(
        (item: IAdminAdvisorMessage) =>
          item.message_id === data.message_id,
      );
      if (!message) {
        emitError(socket, "Message not found.");
        return;
      }
      if (message.sender !== actor.role) {
        emitError(socket, "You can only delete your own messages.");
        return;
      }

      if (data.deleteType === "me") {
        if (actor.role === "admin") message.deletedForAdmin = true;
        else message.deletedForAdvisor = true;
        await conversation.save();
        socket.emit("message_deleted_for_me", {
          conversation_id: data.conversation_id,
          message_id: data.message_id,
        });
        return;
      }

      message.deletedForEveryone = true;
      message.deleted = true;
      message.edited = false;
      await conversation.save();
      await sendToConversationSockets(
        connectedSockets,
        "admin-advisor",
        data.conversation_id,
        "message_deleted_for_everyone",
        {
          conversation_id: data.conversation_id,
          message_id: data.message_id,
          message,
        },
      );
    } catch (error) {
      console.error("Delete message error:", error);
      emitError(socket, "Failed to delete message.");
    }
  });

  socket.on("delete_conversation", async (data: unknown) => {
    try {
      const actor = await currentActor(socket);
      if (!actor) return;
      if (
        (actor.role !== "admin" && actor.role !== "advisor") ||
        !isRecord(data) ||
        typeof data.conversation_id !== "string"
      ) {
        emitError(socket, "Invalid conversation delete data.");
        return;
      }

      const conversation = await getAdminAdvisorConversation(
        actor,
        data.conversation_id,
      );
      if (!conversation) {
        emitError(socket, "Conversation not found.");
        return;
      }

      if (actor.role === "admin") conversation.deletedForAdmin = true;
      else conversation.deletedForAdvisor = true;
      await conversation.save();
      await notifyActorAndLeaveRoom(
        connectedSockets,
        "admin-advisor",
        data.conversation_id,
        actor,
        "conversation_deleted",
        {
          conversation_id: data.conversation_id,
          deletedFor: actor.role,
        },
      );
    } catch (error) {
      console.error("Delete conversation error:", error);
      emitError(socket, "Failed to delete conversation.");
    }
  });

  for (const event of ["mark_message_delivered", "mark_message_read"] as const) {
    socket.on(event, async (data: unknown) => {
      try {
        const actor = await currentActor(socket);
        if (!actor) return;
        if (
          (actor.role !== "admin" && actor.role !== "advisor") ||
          !isRecord(data) ||
          typeof data.conversation_id !== "string" ||
          typeof data.message_id !== "string"
        ) {
          emitError(socket, "Invalid receipt data.");
          return;
        }

        const conversation = await getAdminAdvisorConversation(
          actor,
          data.conversation_id,
        );
        if (!conversation) return;
        const message = conversation.messages.find(
          (item: IAdminAdvisorMessage) =>
            item.message_id === data.message_id,
        );
        if (!message || message.sender === actor.role) return;

        const field = event === "mark_message_read" ? "readAt" : "deliveredAt";
        const timestamp = message[field] ?? new Date();
        if (!message[field]) {
          message[field] = timestamp;
          await conversation.save();
        }

        await sendToConversationSockets(
          connectedSockets,
          "admin-advisor",
          data.conversation_id,
          event === "mark_message_read" ? "message_read" : "message_delivered",
          {
            conversation_id: data.conversation_id,
            message_id: data.message_id,
            [field]: timestamp,
            viewer: actor.role,
          },
        );
      } catch (error) {
        console.error("Message receipt error:", error);
      }
    });
  }

  socket.on("user_typing", async (data: unknown) => {
    const actor = await currentActor(socket);
    if (
      !actor ||
      (actor.role !== "admin" && actor.role !== "advisor") ||
      !isRecord(data) ||
      typeof data.conversation_id !== "string"
    ) {
      return;
    }
    const conversation = await getAdminAdvisorConversation(
      actor,
      data.conversation_id,
    );
    if (!conversation) return;
    await sendToConversationSockets(
      connectedSockets,
      "admin-advisor",
      data.conversation_id,
      "user_typing",
      {
        conversation_id: data.conversation_id,
        sender: actor.role,
        isTyping: data.isTyping === true,
      },
    );
  });
};

const registerUserAdvisorEvents = (
  socket: AuthenticatedSocket,
  connectedSockets: Set<AuthenticatedSocket>,
): void => {
  socket.on("advisor_user_join", async (data: unknown) => {
    const actor = await currentActor(socket);
    if (!actor || !isRecord(data) || typeof data.conversation_id !== "string") {
      return;
    }
    if (actor.role !== "user" && actor.role !== "advisor") {
      socket.emit("user_advisor_error", { message: "Conversation access denied." });
      return;
    }

    const conversation = await getUserAdvisorConversation(actor, data.conversation_id);
    if (!conversation) {
      socket.emit("user_advisor_error", { message: "Conversation not found." });
      return;
    }
    await socket.join(userRoom(data.conversation_id));
  });

  socket.on("advisor_user_leave", async (conversationId: unknown) => {
    const actor = await currentActor(socket);
    if (!actor || (actor.role !== "user" && actor.role !== "advisor")) return;
    if (typeof conversationId !== "string") return;
    const conversation =
      actor.role === "user"
        ? await Conversation.findOne({
            conversation_id: conversationId,
            session_id: actor.safelink_id,
          })
        : await Conversation.findOne({
            conversation_id: conversationId,
            advisor_id: actor.advisor_id,
          });
    if (conversation) await socket.leave(userRoom(conversationId));
  });

  socket.on("advisor_user_send_message", async (data: unknown) => {
    try {
      const actor = await currentActor(socket);
      if (
        !actor ||
        (actor.role !== "user" && actor.role !== "advisor") ||
        !isRecord(data) ||
        typeof data.conversation_id !== "string" ||
        !isText(data.text)
      ) {
        if (actor) socket.emit("user_advisor_error", { message: "Invalid message data." });
        return;
      }

      const conversation = await getUserAdvisorConversation(actor, data.conversation_id);
      if (!conversation) {
        socket.emit("user_advisor_error", { message: "Conversation not found." });
        return;
      }

      const message = {
        message_id: crypto.randomUUID(),
        sender: actor.role,
        text: data.text.trim(),
        timestamp: new Date(),
        edited: false,
        deleted: false,
        deleted_at: null,
        seen_at: null,
        delivered_at: null,
        deleted_for_user: false,
        deleted_for_advisor: false,
        deleted_for_everyone: false,
        reply_to: null,
      };
      conversation.messages.push(message);
      conversation.hidden_for_user = false;
      conversation.hidden_for_advisor = false;
      await conversation.save();
      await sendToConversationSockets(
        connectedSockets,
        "user-advisor",
        data.conversation_id,
        "user_advisor_message",
        {
          conversation_id: data.conversation_id,
          message,
        },
      );
    } catch (error) {
      console.error("User-advisor send message error:", error);
      socket.emit("user_advisor_error", { message: "Failed to send message." });
    }
  });

  socket.on("advisor_user_edit_message", async (data: unknown) => {
    try {
      const actor = await currentActor(socket);
      if (
        !actor ||
        (actor.role !== "user" && actor.role !== "advisor") ||
        !isRecord(data) ||
        typeof data.conversation_id !== "string" ||
        typeof data.message_id !== "string" ||
        !isText(data.text)
      ) {
        return;
      }

      const conversation = await getUserAdvisorConversation(actor, data.conversation_id);
      if (!conversation) return;
      const message = conversation.messages.find(
        (item: IMessage) => item.message_id === data.message_id,
      );
      if (
        !message ||
        message.sender !== actor.role ||
        message.deleted ||
        message.deleted_for_everyone
      ) {
        emitError(socket, "You can only edit your own active messages.");
        return;
      }

      message.text = data.text.trim();
      message.edited = true;
      await conversation.save();
      await sendToConversationSockets(
        connectedSockets,
        "user-advisor",
        data.conversation_id,
        "message_edited",
        {
          conversation_id: data.conversation_id,
          message_id: message.message_id,
          message,
        },
      );
    } catch (error) {
      console.error("User-advisor edit message error:", error);
      emitError(socket, "Failed to edit message.");
    }
  });

  socket.on("advisor_user_delete_message", async (data: unknown) => {
    try {
      const actor = await currentActor(socket);
      if (
        !actor ||
        (actor.role !== "user" && actor.role !== "advisor") ||
        !isRecord(data) ||
        typeof data.conversation_id !== "string" ||
        typeof data.message_id !== "string" ||
        (data.deleteType !== "me" && data.deleteType !== "everyone")
      ) {
        return;
      }

      const conversation = await getUserAdvisorConversation(actor, data.conversation_id);
      if (!conversation) return;
      const message = conversation.messages.find(
        (item: IMessage) => item.message_id === data.message_id,
      );
      if (!message || message.sender !== actor.role) {
        emitError(socket, "You can only delete your own messages.");
        return;
      }

      if (data.deleteType === "me") {
        if (actor.role === "user") message.deleted_for_user = true;
        else message.deleted_for_advisor = true;
        await conversation.save();
        socket.emit("message_deleted_for_me", {
          conversation_id: data.conversation_id,
          message_id: data.message_id,
          viewer: actor.role,
        });
        return;
      }

      message.deleted = true;
      message.deleted_for_everyone = true;
      message.deleted_at = new Date();
      message.edited = false;
      await conversation.save();
      await sendToConversationSockets(
        connectedSockets,
        "user-advisor",
        data.conversation_id,
        "message_deleted_for_everyone",
        {
          conversation_id: data.conversation_id,
          message_id: data.message_id,
          message,
        },
      );
    } catch (error) {
      console.error("User-advisor delete message error:", error);
      emitError(socket, "Failed to delete message.");
    }
  });

  socket.on("advisor_user_hide_conversation", async (data: unknown) => {
    const actor = await currentActor(socket);
    if (
      !actor ||
      (actor.role !== "user" && actor.role !== "advisor") ||
      !isRecord(data) ||
      typeof data.conversation_id !== "string"
    ) {
      return;
    }

    const conversation = await getUserAdvisorConversation(actor, data.conversation_id);
    if (!conversation) return;
    if (actor.role === "user") conversation.hidden_for_user = true;
    else conversation.hidden_for_advisor = true;
    await conversation.save();
    await notifyActorAndLeaveRoom(
      connectedSockets,
      "user-advisor",
      data.conversation_id,
      actor,
      "conversation_deleted",
      {
        conversation_id: data.conversation_id,
        deletedFor: actor.role,
      },
    );
  });

  for (const event of [
    "advisor_user_mark_message_delivered",
    "advisor_user_mark_message_read",
  ] as const) {
    socket.on(event, async (data: unknown) => {
      try {
        const actor = await currentActor(socket);
        if (
          !actor ||
          (actor.role !== "user" && actor.role !== "advisor") ||
          !isRecord(data) ||
          typeof data.conversation_id !== "string" ||
          typeof data.message_id !== "string"
        ) {
          return;
        }

        const conversation = await getUserAdvisorConversation(actor, data.conversation_id);
        if (!conversation) return;
        const message = conversation.messages.find(
          (item: IMessage) => item.message_id === data.message_id,
        );
        if (!message || message.sender === actor.role) return;

        const field = event.endsWith("_read") ? "seen_at" : "delivered_at";
        const timestamp = message[field] ?? new Date();
        if (!message[field]) {
          message[field] = timestamp;
          await conversation.save();
        }

        await sendToConversationSockets(
          connectedSockets,
          "user-advisor",
          data.conversation_id,
          event.endsWith("_read") ? "message_read" : "message_delivered",
          {
            conversation_id: data.conversation_id,
            message_id: data.message_id,
            [field]: timestamp,
            viewer: actor.role,
          },
        );
      } catch (error) {
        console.error("User-advisor receipt error:", error);
      }
    });
  }
};

export const registerSocketHandlers = (
  io: Server,
  options: {
    registerAuthMiddleware?: boolean;
    registerAdminAdvisor?: boolean;
  } = {},
): void => {
  const {
    registerAuthMiddleware = true,
    registerAdminAdvisor = true,
  } = options;
  const connectedSockets = new Set<AuthenticatedSocket>();

  if (registerAuthMiddleware) {
    io.use((socket, next) => {
      authenticateSocket(socket as AuthenticatedSocket)
        .then((actor) => {
          if (!actor) {
            next(new Error("Socket authentication required."));
            return;
          }
          (socket.data as SocketData).handlerActor = actor;
          next();
        })
        .catch(() => next(new Error("Socket authentication failed.")));
    });
  }

  io.on("connection", (rawSocket) => {
    const socket = rawSocket as AuthenticatedSocket;
    connectedSockets.add(socket);
    socket.on("disconnect", () => connectedSockets.delete(socket));
    if (registerAdminAdvisor) {
      registerAdminAdvisorEvents(socket, connectedSockets);
    }
    registerUserAdvisorEvents(socket, connectedSockets);
  });
};
