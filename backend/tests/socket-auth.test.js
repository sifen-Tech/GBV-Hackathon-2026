"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const node_test_1 = __importDefault(require("node:test"));
const Admin_1 = require("../src/models/Admin");
const AdminAdvisorConversation_1 = __importDefault(require("../src/models/AdminAdvisorConversation"));
const Advisor_1 = __importDefault(require("../src/models/Advisor"));
const Conversation_1 = __importDefault(require("../src/models/Conversation"));
const Session_1 = require("../src/models/Session");
const socketHandlers_1 = require("../src/socketHandlers");
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-socket-auth-secret";
process.env.FRONTEND_ORIGINS = "https://app.safelink.test";
const origin = "https://app.safelink.test";
const secret = process.env.JWT_SECRET;
class FakeSocket {
    handshake;
    data = {};
    connected = true;
    rooms = new Set();
    sent = [];
    handlers = new Map();
    constructor(auth = {}, cookie) {
        this.handshake = {
            auth,
            headers: {
                origin,
                ...(cookie ? { cookie } : {}),
            },
        };
    }
    on(event, handler) {
        this.handlers.set(event, handler);
        return this;
    }
    emit(event, data) {
        this.sent.push({ event, data });
        return true;
    }
    async join(room) {
        this.rooms.add(room);
        return this;
    }
    async leave(room) {
        this.rooms.delete(room);
        return this;
    }
    disconnect() {
        this.connected = false;
        return this;
    }
    async clientEmit(event, data) {
        const handler = this.handlers.get(event);
        strict_1.default.ok(handler, `Expected handler for ${event}`);
        await handler(data);
    }
}
class FakeIo {
    middleware;
    connectionHandler;
    sockets = [];
    use(handler) {
        this.middleware = handler;
        return this;
    }
    on(event, handler) {
        if (event === "connection") {
            this.connectionHandler = handler;
        }
        return this;
    }
    to(room) {
        return {
            emit: (event, data) => {
                for (const socket of this.sockets) {
                    if (socket.rooms.has(room))
                        socket.emit(event, data);
                }
            },
        };
    }
    async connect(auth = {}, cookie) {
        const socket = new FakeSocket(auth, cookie);
        if (!this.middleware || !this.connectionHandler) {
            throw new Error("Socket handlers are not registered");
        }
        const error = await new Promise((resolve) => {
            this.middleware(socket, (middlewareError) => resolve(middlewareError));
        });
        if (error)
            return { error };
        this.sockets.push(socket);
        this.connectionHandler(socket);
        return { socket };
    }
}
const sessionStore = new Map();
const advisorStore = new Map();
const adminStore = new Map();
const userConversationStore = new Map();
const adminConversationStore = new Map();
const createConversation = (conversation_id, fields, messages = []) => ({
    conversation_id,
    ...fields,
    messages,
    hidden_for_user: false,
    hidden_for_advisor: false,
    deletedForAdmin: false,
    deletedForAdvisor: false,
    save: async () => undefined,
});
const createSession = (id, fields = {}) => {
    sessionStore.set(id, {
        safelink_id: id,
        token_version: 0,
        revoked_at: null,
        expires_at: new Date(Date.now() + 60_000),
        ...fields,
    });
};
const userCookie = (id, version = 0, expiresIn = "10m") => {
    const token = jsonwebtoken_1.default.sign({ safelink_id: id, role: "user", token_version: version }, secret, { expiresIn });
    return `__Host-safelink_session=${encodeURIComponent(token)}`;
};
const advisorToken = (id, version = 0, expiresIn = "10m") => jsonwebtoken_1.default.sign({ advisor_id: id, role: "advisor", token_version: version }, secret, { expiresIn });
const adminToken = (id, version = 0, expiresIn = "10m") => jsonwebtoken_1.default.sign({ admin_id: id, role: "admin", token_version: version }, secret, { expiresIn });
const createIo = () => {
    const io = new FakeIo();
    (0, socketHandlers_1.registerSocketHandlers)(io);
    return io;
};
node_test_1.default.beforeEach(() => {
    sessionStore.clear();
    advisorStore.clear();
    adminStore.clear();
    userConversationStore.clear();
    adminConversationStore.clear();
    Session_1.Session.findOne = (filter) => ({
        select: async () => filter.safelink_id
            ? sessionStore.get(filter.safelink_id) ?? null
            : null,
    });
    Advisor_1.default.findOne = (filter) => ({
        select: async () => filter.advisor_id ? advisorStore.get(filter.advisor_id) ?? null : null,
    });
    Admin_1.Admin.findOne = async (filter) => filter.admin_id ? adminStore.get(filter.admin_id) ?? null : null;
    Conversation_1.default.findOne = async (filter) => {
        const conversation = userConversationStore.get(filter.conversation_id);
        if (!conversation)
            return null;
        if (filter.session_id !== undefined &&
            conversation.session_id !== filter.session_id) {
            return null;
        }
        if (filter.advisor_id !== undefined &&
            conversation.advisor_id !== filter.advisor_id) {
            return null;
        }
        if (filter.hidden_for_user?.$ne === true &&
            conversation.hidden_for_user === true) {
            return null;
        }
        if (filter.hidden_for_advisor?.$ne === true &&
            conversation.hidden_for_advisor === true) {
            return null;
        }
        return conversation;
    };
    AdminAdvisorConversation_1.default.findOne = async (filter) => {
        const conversation = adminConversationStore.get(filter.conversation_id);
        if (!conversation)
            return null;
        if (filter.admin_id !== undefined &&
            conversation.admin_id !== filter.admin_id) {
            return null;
        }
        if (filter.advisor_id !== undefined &&
            conversation.advisor_id !== filter.advisor_id) {
            return null;
        }
        return conversation;
    };
});
(0, node_test_1.default)("rejects sockets without an authenticated identity", async () => {
    const io = createIo();
    const result = await io.connect();
    strict_1.default.equal(result.socket, undefined);
    strict_1.default.match(result.error?.message ?? "", /authentication required/i);
});
(0, node_test_1.default)("user sessions cannot join or send to another user's conversation", async () => {
    createSession("user-one");
    userConversationStore.set("user-conversation", createConversation("user-conversation", {
        session_id: "user-two",
        advisor_id: "advisor-one",
    }));
    const result = await createIo().connect({}, userCookie("user-one"));
    strict_1.default.ok(result.socket);
    await result.socket.clientEmit("advisor_user_join", {
        conversation_id: "user-conversation",
        advisor_id: "spoofed-advisor",
    });
    await result.socket.clientEmit("advisor_user_send_message", {
        conversation_id: "user-conversation",
        sender: "advisor",
        text: "unauthorized",
    });
    strict_1.default.equal(result.socket.rooms.size, 0);
    strict_1.default.equal(userConversationStore.get("user-conversation").messages.length, 0);
});
(0, node_test_1.default)("authenticated users send messages as their verified identity", async () => {
    createSession("user-one");
    const conversation = createConversation("user-owned", {
        session_id: "user-one",
        advisor_id: "advisor-one",
    });
    userConversationStore.set(conversation.conversation_id, conversation);
    const io = createIo();
    const result = await io.connect({}, userCookie("user-one"));
    strict_1.default.ok(result.socket);
    await result.socket.clientEmit("advisor_user_join", {
        conversation_id: conversation.conversation_id,
        advisor_id: "forged-advisor",
    });
    await result.socket.clientEmit("advisor_user_send_message", {
        conversation_id: conversation.conversation_id,
        sender: "advisor",
        text: "verified user",
    });
    strict_1.default.equal(conversation.messages.length, 1);
    strict_1.default.equal(conversation.messages[0].sender, "user");
    strict_1.default.equal(result.socket.sent.some((item) => item.event === "user_advisor_message"), true);
});
(0, node_test_1.default)("advisors cannot join, mutate, hide, or receipt another advisor's conversation", async () => {
    advisorStore.set("advisor-one", {
        advisor_id: "advisor-one",
        active: true,
        token_version: 0,
    });
    const conversation = createConversation("assigned-to-two", {
        session_id: "user-one",
        advisor_id: "advisor-two",
    }, [{ message_id: "m1", sender: "advisor", text: "private" }]);
    userConversationStore.set(conversation.conversation_id, conversation);
    const result = await createIo().connect({
        role: "advisor",
        token: advisorToken("advisor-one"),
    });
    strict_1.default.ok(result.socket);
    await result.socket.clientEmit("advisor_user_join", {
        conversation_id: conversation.conversation_id,
        advisor_id: "advisor-one",
    });
    await result.socket.clientEmit("advisor_user_send_message", {
        conversation_id: conversation.conversation_id,
        sender: "advisor",
        text: "unauthorized",
    });
    await result.socket.clientEmit("advisor_user_edit_message", {
        conversation_id: conversation.conversation_id,
        message_id: "m1",
        sender: "advisor",
        text: "edited",
    });
    await result.socket.clientEmit("advisor_user_delete_message", {
        conversation_id: conversation.conversation_id,
        message_id: "m1",
        deleteType: "everyone",
    });
    await result.socket.clientEmit("advisor_user_hide_conversation", {
        conversation_id: conversation.conversation_id,
    });
    await result.socket.clientEmit("advisor_user_mark_message_read", {
        conversation_id: conversation.conversation_id,
        message_id: "m1",
    });
    strict_1.default.equal(result.socket.rooms.size, 0);
    strict_1.default.equal(conversation.messages.length, 1);
    strict_1.default.equal(conversation.messages[0].text, "private");
    strict_1.default.equal(conversation.hidden_for_advisor, false);
    strict_1.default.equal(conversation.messages[0].seen_at, undefined);
});
(0, node_test_1.default)("admin sender and receipt viewer are derived from the verified token", async () => {
    adminStore.set("admin-one", { admin_id: "admin-one", token_version: 0 });
    const conversation = createConversation("admin-thread", { admin_id: "admin-one", advisor_id: "advisor-one" }, [
        { message_id: "advisor-message", sender: "advisor", text: "hello" },
        { message_id: "admin-message", sender: "admin", text: "own" },
    ]);
    adminConversationStore.set(conversation.conversation_id, conversation);
    const result = await createIo().connect({
        role: "admin",
        token: adminToken("admin-one"),
    });
    strict_1.default.ok(result.socket);
    await result.socket.clientEmit("join_conversation", conversation.conversation_id);
    await result.socket.clientEmit("send_message", {
        conversation_id: conversation.conversation_id,
        sender: "advisor",
        text: "authenticated admin",
    });
    await result.socket.clientEmit("mark_message_read", {
        conversation_id: conversation.conversation_id,
        message_id: "advisor-message",
        viewer: "advisor",
    });
    const sentMessage = conversation.messages.at(-1);
    strict_1.default.equal(sentMessage.sender, "admin");
    const receipt = result.socket.sent.find((item) => item.event === "message_read");
    strict_1.default.equal(receipt?.data.viewer, "admin");
});
(0, node_test_1.default)("message edits, deletes, and receipts enforce ownership and opposite-side receipts", async () => {
    adminStore.set("admin-one", { admin_id: "admin-one", token_version: 0 });
    const conversation = createConversation("owned-messages", { admin_id: "admin-one", advisor_id: "advisor-one" }, [
        { message_id: "advisor-message", sender: "advisor", text: "advisor" },
        { message_id: "admin-message", sender: "admin", text: "admin" },
    ]);
    adminConversationStore.set(conversation.conversation_id, conversation);
    const result = await createIo().connect({
        role: "admin",
        token: adminToken("admin-one"),
    });
    strict_1.default.ok(result.socket);
    await result.socket.clientEmit("edit_message", {
        conversation_id: conversation.conversation_id,
        message_id: "advisor-message",
        sender: "admin",
        text: "forged edit",
    });
    await result.socket.clientEmit("delete_message", {
        conversation_id: conversation.conversation_id,
        message_id: "advisor-message",
        sender: "admin",
        deleteType: "everyone",
    });
    await result.socket.clientEmit("mark_message_read", {
        conversation_id: conversation.conversation_id,
        message_id: "admin-message",
        viewer: "advisor",
    });
    strict_1.default.equal(conversation.messages[0].text, "advisor");
    strict_1.default.equal(conversation.messages[0].deletedForEveryone, undefined);
    strict_1.default.equal(conversation.messages[1].readAt, undefined);
    strict_1.default.equal(result.socket.sent.some((item) => item.event === "message_read"), false);
});
(0, node_test_1.default)("expired, revoked, and token-version-invalid user identities are rejected", async () => {
    createSession("expired-user");
    createSession("revoked-user", { revoked_at: new Date() });
    createSession("version-user", { token_version: 1 });
    const io = createIo();
    const expired = await io.connect({}, userCookie("expired-user", 0, "-1s"));
    const revoked = await io.connect({}, userCookie("revoked-user"));
    const versionMismatch = await io.connect({}, userCookie("version-user", 0));
    strict_1.default.equal(expired.socket, undefined);
    strict_1.default.equal(revoked.socket, undefined);
    strict_1.default.equal(versionMismatch.socket, undefined);
});
(0, node_test_1.default)("advisor account revocation and token-version changes are rejected", async () => {
    advisorStore.set("inactive-advisor", {
        advisor_id: "inactive-advisor",
        active: false,
        token_version: 0,
    });
    advisorStore.set("rotated-advisor", {
        advisor_id: "rotated-advisor",
        active: true,
        token_version: 1,
    });
    advisorStore.set("expired-advisor", {
        advisor_id: "expired-advisor",
        active: true,
        token_version: 0,
    });
    const io = createIo();
    const inactive = await io.connect({
        role: "advisor",
        token: advisorToken("inactive-advisor"),
    });
    const rotated = await io.connect({
        role: "advisor",
        token: advisorToken("rotated-advisor", 0),
    });
    const expired = await io.connect({
        role: "advisor",
        token: advisorToken("expired-advisor", 0, "-1s"),
    });
    strict_1.default.equal(inactive.socket, undefined);
    strict_1.default.equal(rotated.socket, undefined);
    strict_1.default.equal(expired.socket, undefined);
});
(0, node_test_1.default)("admin identities require a matching token version", async () => {
    adminStore.set("rotated-admin", { admin_id: "rotated-admin", token_version: 2 });
    const result = await createIo().connect({
        role: "admin",
        token: adminToken("rotated-admin", 1),
    });
    strict_1.default.equal(result.socket, undefined);
});
(0, node_test_1.default)("a connected socket is disconnected when its session is revoked", async () => {
    createSession("revoked-after-connect");
    const conversation = createConversation("revocable-thread", {
        session_id: "revoked-after-connect",
        advisor_id: "advisor-one",
    });
    userConversationStore.set(conversation.conversation_id, conversation);
    const result = await createIo().connect({}, userCookie("revoked-after-connect"));
    strict_1.default.ok(result.socket);
    sessionStore.get("revoked-after-connect").revoked_at = new Date();
    await result.socket.clientEmit("advisor_user_send_message", {
        conversation_id: conversation.conversation_id,
        text: "must not be saved",
    });
    strict_1.default.equal(result.socket.connected, false);
    strict_1.default.equal(conversation.messages.length, 0);
});
(0, node_test_1.default)("revoked room members do not receive subsequent conversation events", async () => {
    adminStore.set("admin-one", { admin_id: "admin-one", token_version: 0 });
    advisorStore.set("advisor-one", {
        advisor_id: "advisor-one",
        active: true,
        token_version: 0,
    });
    const conversation = createConversation("revoked-room-member", {
        admin_id: "admin-one",
        advisor_id: "advisor-one",
    });
    adminConversationStore.set(conversation.conversation_id, conversation);
    const io = createIo();
    const admin = await io.connect({
        role: "admin",
        token: adminToken("admin-one"),
    });
    const advisor = await io.connect({
        role: "advisor",
        token: advisorToken("advisor-one"),
    });
    strict_1.default.ok(admin.socket);
    strict_1.default.ok(advisor.socket);
    await admin.socket.clientEmit("join_conversation", conversation.conversation_id);
    await advisor.socket.clientEmit("join_conversation", conversation.conversation_id);
    advisorStore.get("advisor-one").token_version = 1;
    await admin.socket.clientEmit("send_message", {
        conversation_id: conversation.conversation_id,
        text: "not for a revoked socket",
    });
    strict_1.default.equal(advisor.socket.connected, false);
    strict_1.default.equal(advisor.socket.sent.some((item) => item.event === "new_message"), false);
    strict_1.default.equal(admin.socket.sent.some((item) => item.event === "new_message"), true);
});
(0, node_test_1.default)("admin-advisor and user-advisor conversation families remain isolated", async () => {
    createSession("user-one");
    adminStore.set("admin-one", { admin_id: "admin-one", token_version: 0 });
    const sharedId = "same-conversation-id";
    const userConversation = createConversation(sharedId, {
        session_id: "user-one",
        advisor_id: "advisor-one",
    });
    const adminConversation = createConversation(sharedId, {
        admin_id: "admin-one",
        advisor_id: "advisor-one",
    });
    userConversationStore.set(sharedId, userConversation);
    adminConversationStore.set(sharedId, adminConversation);
    const userSocket = await createIo().connect({}, userCookie("user-one"));
    strict_1.default.ok(userSocket.socket);
    await userSocket.socket.clientEmit("join_conversation", sharedId);
    await userSocket.socket.clientEmit("send_message", {
        conversation_id: sharedId,
        sender: "admin",
        text: "cross-family",
    });
    strict_1.default.equal(userSocket.socket.rooms.size, 0);
    strict_1.default.equal(adminConversation.messages.length, 0);
    const adminSocket = await createIo().connect({
        role: "admin",
        token: adminToken("admin-one"),
    });
    strict_1.default.ok(adminSocket.socket);
    await adminSocket.socket.clientEmit("advisor_user_join", {
        conversation_id: sharedId,
    });
    await adminSocket.socket.clientEmit("advisor_user_send_message", {
        conversation_id: sharedId,
        sender: "user",
        text: "cross-family",
    });
    strict_1.default.equal(adminSocket.socket.rooms.size, 0);
    strict_1.default.equal(userConversation.messages.length, 0);
});
(0, node_test_1.default)("survivor JWTs and safelink_auth cookies authenticate user-advisor socket events", async () => {
    createSession("survivor-one");
    const conversation = createConversation("survivor-jwt-thread", {
        session_id: "survivor-one",
        advisor_id: "advisor-one",
    });
    userConversationStore.set(conversation.conversation_id, conversation);
    const survivorJwt = jsonwebtoken_1.default.sign({
        sub: "survivor-one",
        id: "survivor-one",
        role: "survivor",
        token_version: 0,
        safelink_id: "survivor-one",
    }, secret, { expiresIn: "10m" });
    const byAuthToken = await createIo().connect({ token: survivorJwt });
    strict_1.default.ok(byAuthToken.socket);
    await byAuthToken.socket.clientEmit("advisor_user_join", {
        conversation_id: conversation.conversation_id,
    });
    await byAuthToken.socket.clientEmit("advisor_user_send_message", {
        conversation_id: conversation.conversation_id,
        text: "via auth token",
    });
    strict_1.default.equal(conversation.messages.length, 1);
    strict_1.default.equal(conversation.messages[0].sender, "user");
    const byAuthCookie = await createIo().connect({}, `safelink_auth=${encodeURIComponent(survivorJwt)}`);
    strict_1.default.ok(byAuthCookie.socket);
    await byAuthCookie.socket.clientEmit("advisor_user_join", {
        conversation_id: conversation.conversation_id,
    });
    await byAuthCookie.socket.clientEmit("advisor_user_send_message", {
        conversation_id: conversation.conversation_id,
        text: "via safelink_auth cookie",
    });
    strict_1.default.equal(conversation.messages.length, 2);
});
(0, node_test_1.default)("non-production CORS_ORIGINS fallback works when FRONTEND_ORIGINS is unset", async () => {
    const prevFrontendOrigins = process.env.FRONTEND_ORIGINS;
    const prevCorsOrigins = process.env.CORS_ORIGINS;
    delete process.env.FRONTEND_ORIGINS;
    process.env.CORS_ORIGINS = origin;
    try {
        createSession("dev-user");
        const token = jsonwebtoken_1.default.sign({ safelink_id: "dev-user", role: "survivor", token_version: 0 }, secret, { expiresIn: "10m" });
        const result = await createIo().connect({ token });
        strict_1.default.ok(result.socket);
    }
    finally {
        if (prevFrontendOrigins !== undefined) {
            process.env.FRONTEND_ORIGINS = prevFrontendOrigins;
        }
        else {
            delete process.env.FRONTEND_ORIGINS;
        }
        if (prevCorsOrigins !== undefined) {
            process.env.CORS_ORIGINS = prevCorsOrigins;
        }
        else {
            delete process.env.CORS_ORIGINS;
        }
    }
});
(0, node_test_1.default)("registerSocketHandlers preserves server actor when auth middleware is disabled", async () => {
    createSession("survivor-server");
    const conversation = createConversation("server-actor-thread", {
        session_id: "survivor-server",
        advisor_id: "advisor-one",
    });
    userConversationStore.set(conversation.conversation_id, conversation);
    const io = new FakeIo();
    (0, socketHandlers_1.registerSocketHandlers)(io, {
        registerAuthMiddleware: false,
        registerAdminAdvisor: false,
    });
    const token = jsonwebtoken_1.default.sign({ safelink_id: "survivor-server", role: "survivor", token_version: 0 }, secret, { expiresIn: "10m" });
    const socket = new FakeSocket({ token });
    socket.data.actor = { id: "survivor-server", role: "survivor", token_version: 0 };
    io.sockets.push(socket);
    io.connectionHandler(socket);
    await socket.clientEmit("advisor_user_join", {
        conversation_id: conversation.conversation_id,
    });
    await socket.clientEmit("advisor_user_send_message", {
        conversation_id: conversation.conversation_id,
        text: "preserves server actor",
    });
    strict_1.default.deepEqual(socket.data.actor, {
        id: "survivor-server",
        role: "survivor",
        token_version: 0,
    });
    strict_1.default.equal(conversation.messages.length, 1);
});
//# sourceMappingURL=socket-auth.test.js.map