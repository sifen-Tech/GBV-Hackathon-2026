"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = __importDefault(require("node:http"));
const Session_1 = require("../src/models/Session");
const Conversation_1 = __importDefault(require("../src/models/Conversation"));
const app_1 = __importDefault(require("../src/app"));
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-session-cookie-secret";
process.env.FRONTEND_ORIGINS = "https://app.safelink.test";
const sessionStore = new Map();
const conversationUpdates = [];
let server;
let baseUrl = "";
const origin = "https://app.safelink.test";
function queryResult(value) {
    return {
        select: async (_fields) => value,
        then: (onFulfilled, onRejected) => Promise.resolve(value).then(onFulfilled, onRejected),
    };
}
Session_1.Session.exists = async (filter) => filter.safelink_id && sessionStore.has(filter.safelink_id)
    ? { _id: filter.safelink_id }
    : null;
Session_1.Session.create = async (data) => {
    const record = {
        safelink_id: data.safelink_id,
        language: data.language ?? "en",
        password_hash: data.password_hash ?? null,
        token_version: data.token_version ?? 0,
        revoked_at: data.revoked_at ?? null,
        expires_at: data.expires_at,
        consent_accepted_at: data.consent_accepted_at ?? null,
        created_at: new Date(),
        save: async () => {
            sessionStore.set(record.safelink_id, record);
        },
    };
    sessionStore.set(record.safelink_id, record);
    return record;
};
Session_1.Session.findOne = (filter) => queryResult(filter.safelink_id ? sessionStore.get(filter.safelink_id) ?? null : null);
Conversation_1.default.updateMany = async (filter, update) => {
    conversationUpdates.push({ filter, update });
    return { modifiedCount: 0 };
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
    conversationUpdates.length = 0;
});
function cookieValue(response, cookieName) {
    const cookieHeader = response.headers.get("set-cookie") ?? "";
    const match = cookieHeader.match(new RegExp(`${cookieName}=([^;,]+)`));
    strict_1.default.ok(match, `${cookieName} cookie should be present`);
    return decodeURIComponent(match[1]);
}
function cookies(response) {
    return [
        `__Host-safelink_session=${encodeURIComponent(cookieValue(response, "__Host-safelink_session"))}`,
        `__Host-safelink_csrf=${encodeURIComponent(cookieValue(response, "__Host-safelink_csrf"))}`,
    ].join("; ");
}
function authHeaders(response) {
    return { Origin: origin, Cookie: cookies(response) };
}
function csrfHeaders(response) {
    return {
        ...authHeaders(response),
        "X-CSRF-Token": cookieValue(response, "__Host-safelink_csrf"),
    };
}
async function createSession(language = "en", consentAccepted = true) {
    const response = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ language, consentAccepted }),
    });
    strict_1.default.equal(response.status, 201);
    return { response, body: await response.json() };
}
(0, node_test_1.default)("session creation requires explicit consent and records acceptance", async () => {
    const missingConsent = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ language: "en" }),
    });
    strict_1.default.equal(missingConsent.status, 400);
    strict_1.default.equal((await missingConsent.json()).code, "CONSENT_REQUIRED");
    strict_1.default.equal(missingConsent.headers.get("set-cookie"), null);
    strict_1.default.equal(sessionStore.size, 0);
    const declined = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ language: "en", consentAccepted: false }),
    });
    strict_1.default.equal(declined.status, 400);
    strict_1.default.equal((await declined.json()).code, "CONSENT_REQUIRED");
    strict_1.default.equal(declined.headers.get("set-cookie"), null);
    strict_1.default.equal(sessionStore.size, 0);
    const accepted = await createSession("en", true);
    const acceptedSession = sessionStore.get(accepted.body.session.safelink_id);
    strict_1.default.ok(acceptedSession?.consent_accepted_at instanceof Date);
    strict_1.default.ok(Date.now() - acceptedSession.consent_accepted_at.getTime() < 5_000);
});
(0, node_test_1.default)("session creation and valid cookie authenticate only the matching SafeLink session", async () => {
    const first = await createSession("en");
    const second = await createSession("am");
    strict_1.default.match(first.body.session.safelink_id, /^SL-[A-F0-9]{8}$/);
    strict_1.default.equal("token" in first.body, false);
    strict_1.default.equal(typeof first.body.csrfToken, "string");
    strict_1.default.match(first.response.headers.get("set-cookie") ?? "", /__Host-safelink_session=.*HttpOnly/);
    strict_1.default.match(first.response.headers.get("set-cookie") ?? "", /Secure/);
    strict_1.default.match(first.response.headers.get("set-cookie") ?? "", /SameSite=None/);
    const setCookieHeader = first.response.headers.get("set-cookie") ?? "";
    const sessionMaxAge = setCookieHeader.match(/__Host-safelink_session=[^;,]+;[^,]*Max-Age=(\d+)/)?.[1];
    const csrfMaxAge = setCookieHeader.match(/__Host-safelink_csrf=[^;,]+;[^,]*Max-Age=(\d+)/)?.[1];
    strict_1.default.ok(sessionMaxAge);
    strict_1.default.equal(csrfMaxAge, sessionMaxAge);
    const valid = await fetch(`${baseUrl}/session/${first.body.session.safelink_id}`, { headers: authHeaders(first.response) });
    strict_1.default.equal(valid.status, 200);
    const unauthenticated = await fetch(`${baseUrl}/session/${first.body.session.safelink_id}`, { headers: { Origin: origin } });
    strict_1.default.equal(unauthenticated.status, 401);
    const crossUser = await fetch(`${baseUrl}/session/${first.body.session.safelink_id}`, { headers: authHeaders(second.response) });
    strict_1.default.equal(crossUser.status, 403);
});
(0, node_test_1.default)("expired sessions are rejected from cookie authentication and login", async () => {
    const created = await createSession();
    const sessionId = created.body.session.safelink_id;
    sessionStore.get(sessionId).expires_at = new Date(Date.now() - 60_000);
    const privateRead = await fetch(`${baseUrl}/session/${sessionId}`, {
        headers: authHeaders(created.response),
    });
    strict_1.default.equal(privateRead.status, 401);
    const login = await fetch(`${baseUrl}/session/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ safelink_id: sessionId }),
    });
    strict_1.default.equal(login.status, 401);
});
(0, node_test_1.default)("revoked sessions reject existing cookies and future login", async () => {
    const created = await createSession();
    const sessionId = created.body.session.safelink_id;
    const revoke = await fetch(`${baseUrl}/session/me`, {
        method: "DELETE",
        headers: csrfHeaders(created.response),
    });
    strict_1.default.equal(revoke.status, 200);
    strict_1.default.deepEqual(conversationUpdates, [
        {
            filter: { session_id: sessionId },
            update: { $set: { hidden_for_user: true } },
        },
    ]);
    const privateRead = await fetch(`${baseUrl}/session/${sessionId}`, {
        headers: authHeaders(created.response),
    });
    strict_1.default.equal(privateRead.status, 401);
    const login = await fetch(`${baseUrl}/session/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ safelink_id: sessionId }),
    });
    strict_1.default.equal(login.status, 401);
});
(0, node_test_1.default)("logout invalidates the old token version while allowing a fresh login", async () => {
    const created = await createSession();
    const sessionId = created.body.session.safelink_id;
    const logout = await fetch(`${baseUrl}/session/logout`, {
        method: "POST",
        headers: csrfHeaders(created.response),
    });
    strict_1.default.equal(logout.status, 200);
    const oldToken = await fetch(`${baseUrl}/session/${sessionId}`, {
        headers: authHeaders(created.response),
    });
    strict_1.default.equal(oldToken.status, 401);
    const login = await fetch(`${baseUrl}/session/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ safelink_id: sessionId }),
    });
    strict_1.default.equal(login.status, 200);
    const freshToken = await fetch(`${baseUrl}/session/${sessionId}`, {
        headers: authHeaders(login),
    });
    strict_1.default.equal(freshToken.status, 200);
});
(0, node_test_1.default)("state-changing session endpoints require the trusted origin and CSRF token", async () => {
    const created = await createSession();
    const missingCsrf = await fetch(`${baseUrl}/session/logout`, {
        method: "POST",
        headers: authHeaders(created.response),
    });
    strict_1.default.equal(missingCsrf.status, 403);
    const untrustedOrigin = await fetch(`${baseUrl}/session/logout`, {
        method: "POST",
        headers: {
            Cookie: cookies(created.response),
            Origin: "https://attacker.example",
            "X-CSRF-Token": cookieValue(created.response, "__Host-safelink_csrf"),
        },
    });
    strict_1.default.equal(untrustedOrigin.status, 403);
});
//# sourceMappingURL=session-cookie-auth.test.js.map