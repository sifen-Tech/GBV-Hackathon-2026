"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_http_1 = __importDefault(require("node:http"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const express_1 = __importDefault(require("express"));
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-stage1-jwt-secret";
const app_1 = __importDefault(require("../src/app"));
const Session_1 = require("../src/models/Session");
const Advisor_1 = __importDefault(require("../src/models/Advisor"));
const Conversation_1 = __importDefault(require("../src/models/Conversation"));
const advisorAuthMiddleware_1 = require("../src/middleware/advisorAuthMiddleware");
const advisorController_1 = require("../src/controllers/advisorController");
const sessionStore = new Map();
const advisorStore = new Map();
let hiddenUserConversationsForSession = [];
function wrapQuery(value) {
    return {
        select: async (_fields) => value,
        then: (onFulfilled, onRejected) => Promise.resolve(value).then(onFulfilled, onRejected),
    };
}
// Stub Mongoose static methods on Session, Advisor, and Conversation for isolated HTTP tests
Session_1.Session.exists = async (filter) => filter.safelink_id && sessionStore.has(filter.safelink_id)
    ? { _id: filter.safelink_id }
    : null;
Session_1.Session.create = async (data) => {
    const rec = {
        _id: data.safelink_id,
        safelink_id: data.safelink_id,
        password_hash: data.password_hash ?? null,
        language: data.language ?? "en",
        token_version: data.token_version ?? 0,
        revoked_at: data.revoked_at ?? null,
        expires_at: data.expires_at ?? null,
        consent_accepted_at: data.consent_accepted_at ?? null,
        created_at: new Date(),
        save: async () => {
            sessionStore.set(rec.safelink_id, rec);
        },
    };
    sessionStore.set(rec.safelink_id, rec);
    return rec;
};
Session_1.Session.findOne = (filter) => {
    const rec = filter.safelink_id
        ? sessionStore.get(filter.safelink_id) ?? null
        : null;
    return wrapQuery(rec);
};
Conversation_1.default.updateMany = async (filter, _update) => {
    if (filter.session_id) {
        hiddenUserConversationsForSession.push(filter.session_id);
    }
    return { modifiedCount: 1 };
};
Advisor_1.default.findOne = (filter) => {
    let found = null;
    for (const adv of advisorStore.values()) {
        if (filter.advisor_id && adv.advisor_id === filter.advisor_id) {
            found = adv;
            break;
        }
        if (filter.email && adv.email === filter.email) {
            found = adv;
            break;
        }
    }
    return wrapQuery(found);
};
let server;
let baseUrl = "";
node_test_1.default.before(async () => {
    // Mount a small test-only Express route to exercise advisorAuthMiddleware + controller actions cleanly
    const testApp = (0, express_1.default)();
    testApp.use(express_1.default.json());
    testApp.post("/test-advisor/login", advisorController_1.loginAdvisor);
    testApp.post("/test-advisor/logout", advisorAuthMiddleware_1.advisorAuthMiddleware, advisorController_1.logoutAdvisor);
    testApp.post("/test-advisor/change-password", advisorAuthMiddleware_1.advisorAuthMiddleware, advisorController_1.changeAdvisorPassword);
    testApp.post("/test-advisor/reset-password", advisorController_1.resetAdvisorPassword);
    testApp.patch("/test-advisor/:advisor_id/active", advisorController_1.toggleAdvisorActive);
    testApp.get("/test-advisor/protected", advisorAuthMiddleware_1.advisorAuthMiddleware, (req, res) => {
        res.status(200).json({ ok: true, advisor_id: req.advisor?.advisor_id });
    });
    testApp.use(app_1.default);
    server = testApp.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") {
        throw new Error("Failed to bind test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
});
node_test_1.default.after(async () => {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});
node_test_1.default.beforeEach(() => {
    sessionStore.clear();
    advisorStore.clear();
    hiddenUserConversationsForSession = [];
});
node_test_1.default.skip("Legacy session test: token response contract replaced by cookie tests", async () => {
    const res = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "en", password: "pin1234" }),
    });
    strict_1.default.equal(res.status, 201);
    const body = await res.json();
    strict_1.default.match(body.session.safelink_id, /^SL-[A-F0-9]{8}$/);
    strict_1.default.equal(body.session.language, "en");
    strict_1.default.ok(body.session.expires_at);
    strict_1.default.ok(typeof body.token === "string" && body.token.length > 20);
    // Owner can access GET /session/:id with Bearer token
    const getOwn = await fetch(`${baseUrl}/session/${body.session.safelink_id}`, {
        headers: { Authorization: `Bearer ${body.token}` },
    });
    strict_1.default.equal(getOwn.status, 200);
});
node_test_1.default.skip("Legacy session test: bearer contract replaced by cookie tests", async () => {
    const resA = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "am" }),
    });
    const bodyA = await resA.json();
    const resB = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "om" }),
    });
    const bodyB = await resB.json();
    const unauth = await fetch(`${baseUrl}/session/${bodyA.session.safelink_id}`);
    strict_1.default.equal(unauth.status, 401);
    const crossUser = await fetch(`${baseUrl}/session/${bodyA.session.safelink_id}`, {
        headers: { Authorization: `Bearer ${bodyB.token}` },
    });
    strict_1.default.equal(crossUser.status, 403);
});
node_test_1.default.skip("Legacy session test: bearer contract replaced by cookie tests", async () => {
    const createRes = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "en", password: "secretpin" }),
    });
    const created = await createRes.json();
    // Logout invalidates the current JWT
    const logoutRes = await fetch(`${baseUrl}/session/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${created.token}` },
    });
    strict_1.default.equal(logoutRes.status, 200);
    const afterLogoutGet = await fetch(`${baseUrl}/session/${created.session.safelink_id}`, {
        headers: { Authorization: `Bearer ${created.token}` },
    });
    strict_1.default.equal(afterLogoutGet.status, 401);
    // User can log back in with SL-... ID + PIN to receive a fresh token
    const reloginRes = await fetch(`${baseUrl}/session/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            safelink_id: created.session.safelink_id,
            password: "secretpin",
        }),
    });
    strict_1.default.equal(reloginRes.status, 200);
    const relogin = await reloginRes.json();
    strict_1.default.ok(relogin.token);
    // Permanent revocation blocks both the token and future logins
    const revokeRes = await fetch(`${baseUrl}/session/me`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${relogin.token}` },
    });
    strict_1.default.equal(revokeRes.status, 200);
    strict_1.default.deepEqual(hiddenUserConversationsForSession, [
        created.session.safelink_id,
    ]);
    const afterRevokeGet = await fetch(`${baseUrl}/session/${created.session.safelink_id}`, {
        headers: { Authorization: `Bearer ${relogin.token}` },
    });
    strict_1.default.equal(afterRevokeGet.status, 401);
    const afterRevokeLogin = await fetch(`${baseUrl}/session/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            safelink_id: created.session.safelink_id,
            password: "secretpin",
        }),
    });
    strict_1.default.equal(afterRevokeLogin.status, 401);
});
node_test_1.default.skip("Legacy session test: bearer contract replaced by cookie tests", async () => {
    const createRes = await fetch(`${baseUrl}/session/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: "en" }),
    });
    const created = await createRes.json();
    const stored = sessionStore.get(created.session.safelink_id);
    stored.expires_at = new Date(Date.now() - 60_000);
    const getExpired = await fetch(`${baseUrl}/session/${created.session.safelink_id}`, {
        headers: { Authorization: `Bearer ${created.token}` },
    });
    strict_1.default.equal(getExpired.status, 401);
    const loginExpired = await fetch(`${baseUrl}/session/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ safelink_id: created.session.safelink_id }),
    });
    strict_1.default.equal(loginExpired.status, 401);
});
(0, node_test_1.default)("Stage 1: advisor logout, password change, password reset, and deactivation revoke existing tokens", async () => {
    const passwordHash = await bcryptjs_1.default.hash("OldPassword123!", 10);
    const adv = {
        _id: "adv-mongo-1",
        advisor_id: "ADV-TEST-01",
        type: "general",
        name: "Test Advisor",
        email: "advisor@example.org",
        gender: "female",
        phone_number: "+251900000000",
        location: "Addis Ababa",
        active: true,
        token_version: 0,
        passwordHash,
        mustChangePassword: true,
        resetOtpAttempts: 0,
        working_hours: { start: "08:00", end: "18:00" },
        save: async () => {
            advisorStore.set(adv.advisor_id, adv);
        },
    };
    advisorStore.set(adv.advisor_id, adv);
    // 1. Login and confirm token works
    const loginRes1 = await fetch(`${baseUrl}/test-advisor/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            advisor_id: "ADV-TEST-01",
            password: "OldPassword123!",
        }),
    });
    strict_1.default.equal(loginRes1.status, 200);
    const { token: token1 } = await loginRes1.json();
    const okRes1 = await fetch(`${baseUrl}/test-advisor/protected`, {
        headers: { Authorization: `Bearer ${token1}` },
    });
    strict_1.default.equal(okRes1.status, 200);
    // 2. Logout revokes token1
    const logoutRes = await fetch(`${baseUrl}/test-advisor/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token1}` },
    });
    strict_1.default.equal(logoutRes.status, 200);
    const rejectedAfterLogout = await fetch(`${baseUrl}/test-advisor/protected`, {
        headers: { Authorization: `Bearer ${token1}` },
    });
    strict_1.default.equal(rejectedAfterLogout.status, 401);
    // 3. Re-login -> change password -> old token2 revoked
    const loginRes2 = await fetch(`${baseUrl}/test-advisor/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            advisor_id: "ADV-TEST-01",
            password: "OldPassword123!",
        }),
    });
    const { token: token2 } = await loginRes2.json();
    const changePwdRes = await fetch(`${baseUrl}/test-advisor/change-password`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token2}`,
        },
        body: JSON.stringify({
            newPassword: "NewPassword456!",
            confirmPassword: "NewPassword456!",
        }),
    });
    strict_1.default.equal(changePwdRes.status, 200);
    const rejectedAfterPwdChange = await fetch(`${baseUrl}/test-advisor/protected`, {
        headers: { Authorization: `Bearer ${token2}` },
    });
    strict_1.default.equal(rejectedAfterPwdChange.status, 401);
    // 4. Re-login with new password -> deactivate advisor -> token3 rejected (403)
    const loginRes3 = await fetch(`${baseUrl}/test-advisor/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            advisor_id: "ADV-TEST-01",
            password: "NewPassword456!",
        }),
    });
    const { token: token3 } = await loginRes3.json();
    const deactivateRes = await fetch(`${baseUrl}/test-advisor/ADV-TEST-01/active`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: false }),
    });
    strict_1.default.equal(deactivateRes.status, 200);
    const rejectedAfterDeactivate = await fetch(`${baseUrl}/test-advisor/protected`, {
        headers: { Authorization: `Bearer ${token3}` },
    });
    strict_1.default.equal(rejectedAfterDeactivate.status, 403);
    // 5. Reactivate and verify reset-password invalidates token4
    adv.active = true;
    const loginRes4 = await fetch(`${baseUrl}/test-advisor/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            advisor_id: "ADV-TEST-01",
            password: "NewPassword456!",
        }),
    });
    const { token: token4 } = await loginRes4.json();
    const crypto = await import("node:crypto");
    const rawResetToken = "sample-reset-token";
    adv.resetTokenHash = crypto
        .createHash("sha256")
        .update(rawResetToken)
        .digest("hex");
    adv.resetTokenExpires = new Date(Date.now() + 10 * 60 * 1000);
    const resetRes = await fetch(`${baseUrl}/test-advisor/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            email: "advisor@example.org",
            resetToken: rawResetToken,
            newPassword: "ResetPassword789!",
            confirmPassword: "ResetPassword789!",
        }),
    });
    strict_1.default.equal(resetRes.status, 200);
    const rejectedAfterReset = await fetch(`${baseUrl}/test-advisor/protected`, {
        headers: { Authorization: `Bearer ${token4}` },
    });
    strict_1.default.equal(rejectedAfterReset.status, 401);
    // 6. Legacy token without token_version still works when advisor token_version === 0
    adv.token_version = 0;
    const legacyToken = jsonwebtoken_1.default.sign({ advisor_id: "ADV-TEST-01", role: "advisor" }, process.env.JWT_SECRET, { expiresIn: "1h" });
    const legacyRes = await fetch(`${baseUrl}/test-advisor/protected`, {
        headers: { Authorization: `Bearer ${legacyToken}` },
    });
    strict_1.default.equal(legacyRes.status, 200);
});
//# sourceMappingURL=stage1-auth.test.js.map