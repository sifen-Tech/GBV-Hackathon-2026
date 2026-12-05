"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = __importDefault(require("node:http"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const Session_1 = require("../src/models/Session");
const Advisor_1 = __importDefault(require("../src/models/Advisor"));
const Conversation_1 = __importDefault(require("../src/models/Conversation"));
const app_1 = __importDefault(require("../src/app"));
const allowedOrigins_1 = require("../src/config/allowedOrigins");
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-conversation-session-secret";
process.env.FRONTEND_ORIGINS =
    "https://app.safelink.test,http://localhost:5173";
const sessionStore = new Map();
const conversationStore = new Map();
const advisorStore = new Map();
let server;
let baseUrl = "";
const origin = "https://app.safelink.test";
function queryResult(value) {
    return {
        select: async (_fields) => value,
        sort: async (_sort) => value,
        then: (onFulfilled, onRejected) => Promise.resolve(value).then(onFulfilled, onRejected),
    };
}
Session_1.Session.exists = async (filter) => filter.safelink_id && sessionStore.has(filter.safelink_id)
    ? { _id: filter.safelink_id }
    : null;
Session_1.Session.create = async (data) => {
    const record = {
        safelink_id: data.safelink_id,
        token_version: data.token_version ?? 0,
        revoked_at: data.revoked_at ?? null,
        expires_at: data.expires_at,
        save: async () => {
            sessionStore.set(record.safelink_id, record);
        },
    };
    sessionStore.set(record.safelink_id, record);
    return record;
};
Session_1.Session.findOne = (filter) => queryResult(filter.safelink_id ? sessionStore.get(filter.safelink_id) ?? null : null);
Advisor_1.default.findOne = (filter) => queryResult(filter.advisor_id ? advisorStore.get(filter.advisor_id) ?? null : null);
const matches = (record, filter) => Object.entries(filter).every(([key, value]) => {
    if (value &&
        typeof value === "object" &&
        "$ne" in value) {
        return record[key] !== value.$ne;
    }
    return record[key] === value;
});
Conversation_1.default.create = async (data) => {
    const record = {
        conversation_id: data.conversation_id,
        session_id: data.session_id,
        advisor_id: data.advisor_id,
        advisor_type: data.advisor_type ?? "medical",
        hidden_for_user: data.hidden_for_user ?? false,
        hidden_for_advisor: data.hidden_for_advisor ?? false,
        messages: data.messages ?? [],
        recommendation: null,
        suggested_advisor_types: [],
        urgent: data.urgent ?? false,
        created_at: new Date(),
        save: async () => {
            conversationStore.set(record.conversation_id, record);
        },
    };
    conversationStore.set(record.conversation_id, record);
    return record;
};
Conversation_1.default.findOne = (filter) => queryResult([...conversationStore.values()].find((record) => matches(record, filter)) ?? null);
Conversation_1.default.find = (filter) => ({
    sort: async (_sort) => [...conversationStore.values()].filter((record) => matches(record, filter)),
});
Conversation_1.default.updateMany = async (filter, update) => {
    const updated = [...conversationStore.values()].filter((record) => {
        if (filter.conversation_id?.$in) {
            return (filter.conversation_id.$in.includes(record.conversation_id) &&
                record.advisor_id === filter.advisor_id &&
                (filter.hidden_for_advisor?.$ne === undefined ||
                    record.hidden_for_advisor !== filter.hidden_for_advisor.$ne));
        }
        return matches(record, filter);
    });
    for (const record of updated) {
        Object.assign(record, update.$set);
    }
    return { modifiedCount: updated.length };
};
node_test_1.default.before(async () => {
    server = app_1.default.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
        throw new Error("Failed to bind test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
});
node_test_1.default.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
});
node_test_1.default.beforeEach(() => {
    sessionStore.clear();
    conversationStore.clear();
    advisorStore.clear();
});
(0, node_test_1.default)("credentialed CORS reflects configured origins and handles preflight safely", async () => {
    const configuredOrigins = process.env.FRONTEND_ORIGINS;
    process.env.FRONTEND_ORIGINS = `${configuredOrigins},*`;
    try {
        strict_1.default.deepEqual((0, allowedOrigins_1.getAllowedFrontendOrigins)(), [
            "https://app.safelink.test",
            "http://localhost:5173",
        ]);
        const preflight = await fetch(`${baseUrl}/api/conversations/session/SL-OWNER/all`, {
            method: "OPTIONS",
            headers: {
                Origin: "http://localhost:5173",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "content-type",
            },
        });
        strict_1.default.equal(preflight.status, 204);
        strict_1.default.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:5173");
        strict_1.default.equal(preflight.headers.get("access-control-allow-credentials"), "true");
        strict_1.default.match(preflight.headers.get("access-control-allow-headers") ?? "", /content-type/i);
        const productionOriginResponse = await fetch(`${baseUrl}/health`, {
            headers: { Origin: "https://app.safelink.test" },
        });
        strict_1.default.equal(productionOriginResponse.headers.get("access-control-allow-origin"), "https://app.safelink.test");
        strict_1.default.equal(productionOriginResponse.headers.get("access-control-allow-credentials"), "true");
        const rejectedPreflight = await fetch(`${baseUrl}/api/conversations/session/SL-OWNER/all`, {
            method: "OPTIONS",
            headers: {
                Origin: "https://attacker.example",
                "Access-Control-Request-Method": "GET",
            },
        });
        strict_1.default.equal(rejectedPreflight.headers.get("access-control-allow-origin"), null);
        strict_1.default.equal(rejectedPreflight.headers.get("access-control-allow-credentials"), null);
        const rejectedConversationRead = await fetch(`${baseUrl}/api/conversations/session/SL-OWNER/all`, { headers: { Origin: "https://attacker.example" } });
        strict_1.default.equal(rejectedConversationRead.status, 403);
        strict_1.default.equal(rejectedConversationRead.headers.get("access-control-allow-origin"), null);
    }
    finally {
        process.env.FRONTEND_ORIGINS = configuredOrigins;
    }
});
function cookieValue(response, cookieName) {
    const cookieHeader = response.headers.get("set-cookie") ?? "";
    const match = cookieHeader.match(new RegExp(`${cookieName}=([^;,]+)`));
    strict_1.default.ok(match, `${cookieName} cookie should be present`);
    return decodeURIComponent(match[1]);
}
function requestHeaders(response) {
    return {
        Origin: origin,
        Cookie: [
            `__Host-safelink_session=${encodeURIComponent(cookieValue(response, "__Host-safelink_session"))}`,
            `__Host-safelink_csrf=${encodeURIComponent(cookieValue(response, "__Host-safelink_csrf"))}`,
        ].join("; "),
        "X-CSRF-Token": cookieValue(response, "__Host-safelink_csrf"),
    };
}
function sessionCookie(response) {
    return `__Host-safelink_session=${encodeURIComponent(cookieValue(response, "__Host-safelink_session"))}`;
}
async function createSession() {
    const response = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ language: "en", consentAccepted: true }),
    });
    strict_1.default.equal(response.status, 201);
    return { response, body: await response.json() };
}
function advisorToken(advisor_id) {
    return jsonwebtoken_1.default.sign({ advisor_id, role: "advisor", token_version: 0 }, process.env.JWT_SECRET);
}
(0, node_test_1.default)("user conversation creation and reads use only the authenticated session", async () => {
    const owner = await createSession();
    const other = await createSession();
    const missingCsrf = await fetch(`${baseUrl}/api/conversations/request/medical`, {
        method: "POST",
        headers: {
            Origin: origin,
            Cookie: requestHeaders(owner.response).Cookie,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
    });
    strict_1.default.equal(missingCsrf.status, 403);
    const untrustedOrigin = await fetch(`${baseUrl}/api/conversations/request/medical`, {
        method: "POST",
        headers: {
            ...requestHeaders(owner.response),
            Origin: "https://attacker.example",
            "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
    });
    strict_1.default.equal(untrustedOrigin.status, 403);
    const mismatchedSession = await fetch(`${baseUrl}/api/conversations/request/medical`, {
        method: "POST",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            session_id: other.body.session.safelink_id,
        }),
    });
    strict_1.default.equal(mismatchedSession.status, 403);
    const createOwnerConversation = await fetch(`${baseUrl}/api/conversations/request/medical`, {
        method: "POST",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
    });
    strict_1.default.equal(createOwnerConversation.status, 201);
    const ownerConversationBody = await createOwnerConversation.json();
    const ownerConversation = ownerConversationBody.conversation;
    strict_1.default.equal(ownerConversation.session_id, owner.body.session.safelink_id);
    const createOtherConversation = await fetch(`${baseUrl}/api/conversations/request/medical`, {
        method: "POST",
        headers: {
            ...requestHeaders(other.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
    });
    strict_1.default.equal(createOtherConversation.status, 201);
    const otherConversation = (await createOtherConversation.json()).conversation;
    const ownSessionList = await fetch(`${baseUrl}/api/conversations/session/${owner.body.session.safelink_id}/all`, { headers: requestHeaders(owner.response) });
    strict_1.default.equal(ownSessionList.status, 200);
    strict_1.default.equal(ownSessionList.headers.get("access-control-allow-origin"), origin);
    strict_1.default.equal(ownSessionList.headers.get("access-control-allow-credentials"), "true");
    strict_1.default.equal((await ownSessionList.json()).conversations.length, 1);
    const crossSessionList = await fetch(`${baseUrl}/api/conversations/session/${other.body.session.safelink_id}/all`, { headers: requestHeaders(owner.response) });
    strict_1.default.equal(crossSessionList.status, 404);
    const crossSessionRead = await fetch(`${baseUrl}/api/conversations/${otherConversation.conversation_id}`, { headers: requestHeaders(owner.response) });
    strict_1.default.equal(crossSessionRead.status, 404);
    const ownRead = await fetch(`${baseUrl}/api/conversations/${ownerConversation.conversation_id}`, { headers: requestHeaders(owner.response) });
    strict_1.default.equal(ownRead.status, 200);
});
(0, node_test_1.default)("advisor conversation reads require the assigned active advisor", async () => {
    advisorStore.set("ADV-ONE", {
        advisor_id: "ADV-ONE",
        active: true,
        token_version: 0,
    });
    advisorStore.set("ADV-TWO", {
        advisor_id: "ADV-TWO",
        active: true,
        token_version: 0,
    });
    const conversation = await Conversation_1.default.create({
        conversation_id: "CONV-ADVISOR-ONE",
        session_id: "SL-OWNER",
        advisor_id: "ADV-ONE",
        advisor_type: "general",
    });
    const crossAdvisorRead = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}`, {
        headers: {
            Authorization: `Bearer ${advisorToken("ADV-TWO")}`,
        },
    });
    strict_1.default.equal(crossAdvisorRead.status, 404);
    const assignedAdvisorRead = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}`, {
        headers: {
            Authorization: `Bearer ${advisorToken("ADV-ONE")}`,
        },
    });
    strict_1.default.equal(assignedAdvisorRead.status, 200);
    const aliasCrossAdvisorRead = await fetch(`${baseUrl}/api/advisors/conversation/${conversation.conversation_id}`, {
        headers: {
            Authorization: `Bearer ${advisorToken("ADV-TWO")}`,
        },
    });
    strict_1.default.equal(aliasCrossAdvisorRead.status, 404);
    const aliasAssignedRead = await fetch(`${baseUrl}/api/advisor/conversation/${conversation.conversation_id}`, {
        headers: {
            Authorization: `Bearer ${advisorToken("ADV-ONE")}`,
        },
    });
    strict_1.default.equal(aliasAssignedRead.status, 200);
});
(0, node_test_1.default)("expired advisor JWTs are rejected by protected conversation routes", async () => {
    advisorStore.set("ADV-EXPIRED", {
        advisor_id: "ADV-EXPIRED",
        active: true,
        token_version: 0,
    });
    const expiredToken = jsonwebtoken_1.default.sign({
        advisor_id: "ADV-EXPIRED",
        role: "advisor",
        token_version: 0,
        exp: Math.floor(Date.now() / 1000) - 60,
    }, process.env.JWT_SECRET);
    const response = await fetch(`${baseUrl}/api/conversations/pending`, {
        headers: { Authorization: `Bearer ${expiredToken}` },
    });
    strict_1.default.equal(response.status, 401);
});
(0, node_test_1.default)("CSRF token bootstrap restores a token after a page reload", async () => {
    const session = await createSession();
    const csrfBootstrap = await fetch(`${baseUrl}/session/csrf`, {
        headers: {
            Origin: origin,
            Cookie: sessionCookie(session.response),
        },
    });
    strict_1.default.equal(csrfBootstrap.status, 200);
    const csrfBody = await csrfBootstrap.json();
    strict_1.default.equal(typeof csrfBody.csrfToken, "string");
    strict_1.default.equal(cookieValue(csrfBootstrap, "__Host-safelink_csrf"), csrfBody.csrfToken);
    const request = await fetch(`${baseUrl}/api/conversations/request/medical`, {
        method: "POST",
        headers: {
            Origin: origin,
            Cookie: `${sessionCookie(session.response)}; __Host-safelink_csrf=${encodeURIComponent(csrfBody.csrfToken)}`,
            "X-CSRF-Token": csrfBody.csrfToken,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
    });
    strict_1.default.equal(request.status, 201);
});
(0, node_test_1.default)("legacy advisor mutation routes enforce assignment under both aliases", async () => {
    advisorStore.set("ADV-ONE", {
        advisor_id: "ADV-ONE",
        active: true,
        token_version: 0,
    });
    advisorStore.set("ADV-TWO", {
        advisor_id: "ADV-TWO",
        active: true,
        token_version: 0,
    });
    const conversation = await Conversation_1.default.create({
        conversation_id: "CONV-LEGACY-ADVISOR",
        session_id: "SL-OWNER",
        advisor_id: "ADV-ONE",
        advisor_type: "general",
    });
    const headers = {
        Authorization: `Bearer ${advisorToken("ADV-TWO")}`,
        "Content-Type": "application/json",
    };
    const id = conversation.conversation_id;
    const postMessage = await fetch(`${baseUrl}/api/advisor/conversation/${id}/message`, {
        method: "POST",
        headers,
        body: JSON.stringify({ sender: "user", text: "Not authorized" }),
    });
    strict_1.default.equal(postMessage.status, 404);
    const editMessage = await fetch(`${baseUrl}/api/advisors/conversation/${id}/message/0`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ text: "Not authorized" }),
    });
    strict_1.default.equal(editMessage.status, 404);
    const clear = await fetch(`${baseUrl}/api/advisor/conversation/${id}/clear`, { method: "POST", headers });
    strict_1.default.equal(clear.status, 404);
    const remove = await fetch(`${baseUrl}/api/advisors/conversation/${id}`, {
        method: "DELETE",
        headers,
    });
    strict_1.default.equal(remove.status, 404);
    const suggest = await fetch(`${baseUrl}/api/advisor/conversation/${id}/suggest`, {
        method: "POST",
        headers,
        body: JSON.stringify({ types: ["legal"] }),
    });
    strict_1.default.equal(suggest.status, 404);
});
(0, node_test_1.default)("message operations derive sender and restrict edits and deletes to the author", async () => {
    const owner = await createSession();
    const other = await createSession();
    const ownerId = owner.body.session.safelink_id;
    const otherId = other.body.session.safelink_id;
    const conversation = await Conversation_1.default.create({
        conversation_id: "CONV-MESSAGE-OWNERSHIP",
        session_id: ownerId,
        advisor_id: "ADV-ONE",
        advisor_type: "general",
        messages: [
            {
                message_id: "MSG-USER",
                sender: "user",
                text: "User-authored message",
                deleted: false,
                edited: false,
                seen_at: null,
            },
            {
                message_id: "MSG-ADVISOR",
                sender: "advisor",
                text: "Advisor-authored message",
                deleted: false,
                edited: false,
                seen_at: null,
            },
        ],
    });
    const crossUserMutation = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message`, {
        method: "POST",
        headers: {
            ...requestHeaders(other.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ sender: "advisor", text: "Not authorized" }),
    });
    strict_1.default.equal(crossUserMutation.status, 404);
    strict_1.default.equal(conversation.session_id, ownerId);
    strict_1.default.notEqual(conversation.session_id, otherId);
    const spoofedSender = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message`, {
        method: "POST",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ sender: "advisor", text: "User message" }),
    });
    strict_1.default.equal(spoofedSender.status, 200);
    const spoofedBody = await spoofedSender.json();
    strict_1.default.equal(spoofedBody.conversation.messages.at(-1).sender, "user");
    const editOtherParticipant = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-ADVISOR`, {
        method: "PATCH",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: "Attempted edit" }),
    });
    strict_1.default.equal(editOtherParticipant.status, 403);
    const editOwnMessage = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-USER`, {
        method: "PATCH",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: "Updated user message" }),
    });
    strict_1.default.equal(editOwnMessage.status, 200);
    const deleteOtherParticipant = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-ADVISOR`, {
        method: "DELETE",
        headers: requestHeaders(owner.response),
    });
    strict_1.default.equal(deleteOtherParticipant.status, 403);
    const deleteOwnMessage = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-USER`, {
        method: "DELETE",
        headers: requestHeaders(owner.response),
    });
    strict_1.default.equal(deleteOwnMessage.status, 200);
});
(0, node_test_1.default)("advisor messages, recommendations, visibility, and receipts are assignment-scoped", async () => {
    advisorStore.set("ADV-ONE", {
        advisor_id: "ADV-ONE",
        active: true,
        token_version: 0,
    });
    advisorStore.set("ADV-TWO", {
        advisor_id: "ADV-TWO",
        active: true,
        token_version: 0,
    });
    const conversation = await Conversation_1.default.create({
        conversation_id: "CONV-ADVISOR-MUTATIONS",
        session_id: "SL-OWNER",
        advisor_id: "ADV-ONE",
        advisor_type: "general",
        messages: [
            {
                message_id: "MSG-USER",
                sender: "user",
                text: "User-authored message",
                deleted: false,
                edited: false,
                seen_at: null,
            },
            {
                message_id: "MSG-ADVISOR",
                sender: "advisor",
                text: "Advisor-authored message",
                deleted: false,
                edited: false,
                seen_at: null,
            },
        ],
    });
    const advisorOne = {
        Authorization: `Bearer ${advisorToken("ADV-ONE")}`,
    };
    const advisorTwo = {
        Authorization: `Bearer ${advisorToken("ADV-TWO")}`,
    };
    const crossAdvisorPost = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message`, {
        method: "POST",
        headers: { ...advisorTwo, "Content-Type": "application/json" },
        body: JSON.stringify({ sender: "user", text: "Not authorized" }),
    });
    strict_1.default.equal(crossAdvisorPost.status, 404);
    const advisorPost = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message`, {
        method: "POST",
        headers: { ...advisorOne, "Content-Type": "application/json" },
        body: JSON.stringify({ sender: "user", text: "Advisor response" }),
    });
    strict_1.default.equal(advisorPost.status, 200);
    strict_1.default.equal((await advisorPost.json()).conversation.messages.at(-1).sender, "advisor");
    const crossAdvisorRecommendation = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/recommend`, {
        method: "POST",
        headers: { ...advisorTwo, "Content-Type": "application/json" },
        body: JSON.stringify({
            facility_id: "FAC-1",
            facility_name: "Facility",
            location: "Location",
            contact: "Contact",
            notes: "Notes",
        }),
    });
    strict_1.default.equal(crossAdvisorRecommendation.status, 404);
    const spoofedViewer = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/seen`, {
        method: "PATCH",
        headers: {
            ...advisorOne,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ viewer: "user" }),
    });
    strict_1.default.equal(spoofedViewer.status, 200);
    strict_1.default.ok(conversation.messages[0].seen_at);
    strict_1.default.equal(conversation.messages[1].seen_at, null);
});
(0, node_test_1.default)("admins and anonymous callers do not receive ordinary conversation access", async () => {
    const conversation = await Conversation_1.default.create({
        conversation_id: "CONV-NO-ADMIN-FALLBACK",
        session_id: "SL-OWNER",
        advisor_id: "ADV-ONE",
        advisor_type: "general",
    });
    const anonymous = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}`);
    strict_1.default.equal(anonymous.status, 403);
    const anonymousPending = await fetch(`${baseUrl}/api/conversations/pending`);
    strict_1.default.equal(anonymousPending.status, 401);
    const adminToken = jsonwebtoken_1.default.sign({ admin_id: "ADMIN-1", role: "admin" }, process.env.JWT_SECRET);
    const adminRead = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
    });
    strict_1.default.equal(adminRead.status, 403);
});
(0, node_test_1.default)("bulk message operations stay author-scoped and survivor clearing hides the conversation", async () => {
    const owner = await createSession();
    const conversation = await Conversation_1.default.create({
        conversation_id: "CONV-BULK-MESSAGES",
        session_id: owner.body.session.safelink_id,
        advisor_id: "ADV-ONE",
        advisor_type: "general",
        messages: [
            {
                message_id: "MSG-USER-1",
                sender: "user",
                text: "User message",
                deleted: false,
                edited: false,
                seen_at: null,
            },
            {
                message_id: "MSG-ADVISOR-1",
                sender: "advisor",
                text: "Advisor message",
                deleted: false,
                edited: false,
                seen_at: null,
            },
        ],
    });
    const mixedBulk = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/messages/bulk`, {
        method: "DELETE",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ message_ids: ["MSG-USER-1", "MSG-ADVISOR-1"] }),
    });
    strict_1.default.equal(mixedBulk.status, 403);
    strict_1.default.equal(conversation.messages[0].deleted, false);
    const ownBulk = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/messages/bulk`, {
        method: "DELETE",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ message_ids: ["MSG-USER-1"] }),
    });
    strict_1.default.equal(ownBulk.status, 200);
    strict_1.default.equal(conversation.messages[0].deleted, true);
    strict_1.default.equal(conversation.messages[1].deleted, false);
    const addUserMessage = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/message`, {
        method: "POST",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ text: "Another user message" }),
    });
    strict_1.default.equal(addUserMessage.status, 200);
    const messagesBeforeClear = structuredClone(conversation.messages);
    const clearOwnMessages = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/messages`, {
        method: "DELETE",
        headers: requestHeaders(owner.response),
    });
    strict_1.default.equal(clearOwnMessages.status, 200);
    strict_1.default.equal(conversation.hidden_for_user, true);
    strict_1.default.deepEqual(conversation.messages, messagesBeforeClear);
});
(0, node_test_1.default)("survivor clear hides only their view and preserves advisor history", async () => {
    const owner = await createSession();
    const ownerId = owner.body.session.safelink_id;
    advisorStore.set("ADV-ASSIGNED", {
        advisor_id: "ADV-ASSIGNED",
        active: true,
        token_version: 0,
    });
    const conversation = await Conversation_1.default.create({
        conversation_id: "CONV-SURVIVOR-CLEAR",
        session_id: ownerId,
        advisor_id: "ADV-ASSIGNED",
        advisor_type: "general",
        urgent: true,
        messages: [
            {
                message_id: "MSG-USER-HISTORY",
                sender: "user",
                text: "Survivor history",
                deleted: false,
                deleted_at: null,
                edited: false,
                seen_at: null,
                reply_to: null,
            },
            {
                message_id: "MSG-ADVISOR-HISTORY",
                sender: "advisor",
                text: "Advisor history",
                deleted: false,
                deleted_at: null,
                edited: false,
                seen_at: null,
                reply_to: null,
            },
        ],
    });
    const originalMessages = structuredClone(conversation.messages);
    const clear = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}/messages`, {
        method: "DELETE",
        headers: requestHeaders(owner.response),
    });
    strict_1.default.equal(clear.status, 200);
    strict_1.default.equal(conversation.hidden_for_user, true);
    strict_1.default.equal(conversation.hidden_for_advisor, false);
    strict_1.default.deepEqual(conversation.messages, originalMessages);
    strict_1.default.equal(conversation.urgent, true);
    const userList = await fetch(`${baseUrl}/api/conversations/session/${ownerId}/all`, { headers: requestHeaders(owner.response) });
    strict_1.default.equal(userList.status, 200);
    strict_1.default.deepEqual((await userList.json()).conversations, []);
    const userRead = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}`, { headers: requestHeaders(owner.response) });
    strict_1.default.equal(userRead.status, 404);
    const advisorRead = await fetch(`${baseUrl}/api/conversations/${conversation.conversation_id}`, {
        headers: {
            Authorization: `Bearer ${advisorToken("ADV-ASSIGNED")}`,
        },
    });
    strict_1.default.equal(advisorRead.status, 200);
    const advisorBody = await advisorRead.json();
    strict_1.default.deepEqual(advisorBody.conversation.messages, originalMessages);
    const newSupportRequest = await fetch(`${baseUrl}/api/conversations/request/medical`, {
        method: "POST",
        headers: {
            ...requestHeaders(owner.response),
            "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
    });
    strict_1.default.equal(newSupportRequest.status, 201);
    const newConversation = (await newSupportRequest.json()).conversation;
    strict_1.default.notEqual(newConversation.conversation_id, conversation.conversation_id);
    strict_1.default.equal(newConversation.session_id, ownerId);
    strict_1.default.equal(conversation.hidden_for_user, true);
    strict_1.default.deepEqual(conversation.messages, originalMessages);
});
(0, node_test_1.default)("advisor hide and bulk hide operations are scoped to that advisor's assignment", async () => {
    advisorStore.set("ADV-ONE", {
        advisor_id: "ADV-ONE",
        active: true,
        token_version: 0,
    });
    advisorStore.set("ADV-TWO", {
        advisor_id: "ADV-TWO",
        active: true,
        token_version: 0,
    });
    const first = await Conversation_1.default.create({
        conversation_id: "CONV-HIDE-ONE",
        session_id: "SL-ONE",
        advisor_id: "ADV-ONE",
        advisor_type: "general",
    });
    const second = await Conversation_1.default.create({
        conversation_id: "CONV-HIDE-TWO",
        session_id: "SL-TWO",
        advisor_id: "ADV-TWO",
        advisor_type: "general",
    });
    const advisorOne = {
        Authorization: `Bearer ${advisorToken("ADV-ONE")}`,
        "Content-Type": "application/json",
    };
    const crossHide = await fetch(`${baseUrl}/api/conversations/${second.conversation_id}/advisor`, {
        method: "DELETE",
        headers: advisorOne,
    });
    strict_1.default.equal(crossHide.status, 404);
    strict_1.default.equal(second.hidden_for_advisor, false);
    const ownHide = await fetch(`${baseUrl}/api/conversations/${first.conversation_id}/advisor`, {
        method: "DELETE",
        headers: advisorOne,
    });
    strict_1.default.equal(ownHide.status, 200);
    strict_1.default.equal(first.hidden_for_advisor, true);
    const bulkHide = await fetch(`${baseUrl}/api/conversations/chats/bulk`, {
        method: "DELETE",
        headers: advisorOne,
        body: JSON.stringify({
            conversation_ids: [first.conversation_id, second.conversation_id],
        }),
    });
    strict_1.default.equal(bulkHide.status, 200);
    strict_1.default.equal(second.hidden_for_advisor, false);
});
//# sourceMappingURL=conversation-user-auth.test.js.map