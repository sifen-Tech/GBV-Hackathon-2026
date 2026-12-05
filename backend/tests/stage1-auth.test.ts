import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import express from "express";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-stage1-jwt-secret";

import app from "../src/app";
import { Session } from "../src/models/Session";
import Advisor from "../src/models/Advisor";
import Conversation from "../src/models/Conversation";
import { advisorAuthMiddleware } from "../src/middleware/advisorAuthMiddleware";
import {
  changeAdvisorPassword,
  loginAdvisor,
  logoutAdvisor,
  resetAdvisorPassword,
  toggleAdvisorActive,
} from "../src/controllers/advisorController";

type SessionRecord = {
  _id: string;
  safelink_id: string;
  password_hash: string | null;
  language: "en" | "am" | "om";
  token_version: number;
  revoked_at: Date | null;
  expires_at: Date | null;
  consent_accepted_at: Date | null;
  created_at: Date;
  save: () => Promise<void>;
};

type AdvisorRecord = {
  _id: string;
  advisor_id: string;
  type: "medical" | "legal" | "psychological" | "general";
  name: string;
  email: string;
  gender: "male" | "female";
  phone_number: string;
  location: string;
  active: boolean;
  token_version: number;
  passwordHash: string;
  mustChangePassword: boolean;
  resetTokenHash?: string | null;
  resetTokenExpires?: Date | null;
  resetOtpHash?: string | null;
  resetOtpExpires?: Date | null;
  resetOtpAttempts: number;
  working_hours: { start: string; end: string };
  save: () => Promise<void>;
};

const sessionStore = new Map<string, SessionRecord>();
const advisorStore = new Map<string, AdvisorRecord>();
let hiddenUserConversationsForSession: string[] = [];

function wrapQuery<T>(value: T | null) {
  return {
    select: async (_fields: string) => value,
    then: (
      onFulfilled?: (v: T | null) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) => Promise.resolve(value).then(onFulfilled, onRejected),
  };
}

// Stub Mongoose static methods on Session, Advisor, and Conversation for isolated HTTP tests
(Session as any).exists = async (filter: { safelink_id?: string }) =>
  filter.safelink_id && sessionStore.has(filter.safelink_id)
    ? { _id: filter.safelink_id }
    : null;

(Session as any).create = async (data: Partial<SessionRecord>) => {
  const rec: SessionRecord = {
    _id: data.safelink_id!,
    safelink_id: data.safelink_id!,
    password_hash: data.password_hash ?? null,
    language: (data.language as "en" | "am" | "om") ?? "en",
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

(Session as any).findOne = (filter: { safelink_id?: string }) => {
  const rec = filter.safelink_id
    ? sessionStore.get(filter.safelink_id) ?? null
    : null;
  return wrapQuery(rec);
};

(Conversation as any).updateMany = async (
  filter: { session_id?: string },
  _update: unknown,
) => {
  if (filter.session_id) {
    hiddenUserConversationsForSession.push(filter.session_id);
  }
  return { modifiedCount: 1 };
};

(Advisor as any).findOne = (filter: {
  advisor_id?: string;
  email?: string;
}) => {
  let found: AdvisorRecord | null = null;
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

let server: http.Server;
let baseUrl = "";

test.before(async () => {
  // Mount a small test-only Express route to exercise advisorAuthMiddleware + controller actions cleanly
  const testApp = express();
  testApp.use(express.json());
  testApp.post("/test-advisor/login", loginAdvisor);
  testApp.post("/test-advisor/logout", advisorAuthMiddleware, logoutAdvisor);
  testApp.post(
    "/test-advisor/change-password",
    advisorAuthMiddleware,
    changeAdvisorPassword,
  );
  testApp.post("/test-advisor/reset-password", resetAdvisorPassword);
  testApp.patch(
    "/test-advisor/:advisor_id/active",
    toggleAdvisorActive,
  );
  testApp.get("/test-advisor/protected", advisorAuthMiddleware, (req: any, res) => {
    res.status(200).json({ ok: true, advisor_id: req.advisor?.advisor_id });
  });
  testApp.use(app);

  server = testApp.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind test server");
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
});

test.beforeEach(() => {
  sessionStore.clear();
  advisorStore.clear();
  hiddenUserConversationsForSession = [];
});

test.skip("Legacy session test: token response contract replaced by cookie tests", async () => {
  const res = await fetch(`${baseUrl}/session/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "en", password: "pin1234" }),
  });

  assert.equal(res.status, 201);
  const body = await res.json();
  assert.match(body.session.safelink_id, /^SL-[A-F0-9]{8}$/);
  assert.equal(body.session.language, "en");
  assert.ok(body.session.expires_at);
  assert.ok(typeof body.token === "string" && body.token.length > 20);

  // Owner can access GET /session/:id with Bearer token
  const getOwn = await fetch(`${baseUrl}/session/${body.session.safelink_id}`, {
    headers: { Authorization: `Bearer ${body.token}` },
  });
  assert.equal(getOwn.status, 200);
});

test.skip("Legacy session test: bearer contract replaced by cookie tests", async () => {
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
  assert.equal(unauth.status, 401);

  const crossUser = await fetch(`${baseUrl}/session/${bodyA.session.safelink_id}`, {
    headers: { Authorization: `Bearer ${bodyB.token}` },
  });
  assert.equal(crossUser.status, 403);
});

test.skip("Legacy session test: bearer contract replaced by cookie tests", async () => {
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
  assert.equal(logoutRes.status, 200);

  const afterLogoutGet = await fetch(
    `${baseUrl}/session/${created.session.safelink_id}`,
    {
      headers: { Authorization: `Bearer ${created.token}` },
    },
  );
  assert.equal(afterLogoutGet.status, 401);

  // User can log back in with SL-... ID + PIN to receive a fresh token
  const reloginRes = await fetch(`${baseUrl}/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      safelink_id: created.session.safelink_id,
      password: "secretpin",
    }),
  });
  assert.equal(reloginRes.status, 200);
  const relogin = await reloginRes.json();
  assert.ok(relogin.token);

  // Permanent revocation blocks both the token and future logins
  const revokeRes = await fetch(`${baseUrl}/session/me`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${relogin.token}` },
  });
  assert.equal(revokeRes.status, 200);
  assert.deepEqual(hiddenUserConversationsForSession, [
    created.session.safelink_id,
  ]);

  const afterRevokeGet = await fetch(
    `${baseUrl}/session/${created.session.safelink_id}`,
    {
      headers: { Authorization: `Bearer ${relogin.token}` },
    },
  );
  assert.equal(afterRevokeGet.status, 401);

  const afterRevokeLogin = await fetch(`${baseUrl}/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      safelink_id: created.session.safelink_id,
      password: "secretpin",
    }),
  });
  assert.equal(afterRevokeLogin.status, 401);
});

test.skip("Legacy session test: bearer contract replaced by cookie tests", async () => {
  const createRes = await fetch(`${baseUrl}/session/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "en" }),
  });
  const created = await createRes.json();

  const stored = sessionStore.get(created.session.safelink_id)!;
  stored.expires_at = new Date(Date.now() - 60_000);

  const getExpired = await fetch(
    `${baseUrl}/session/${created.session.safelink_id}`,
    {
      headers: { Authorization: `Bearer ${created.token}` },
    },
  );
  assert.equal(getExpired.status, 401);

  const loginExpired = await fetch(`${baseUrl}/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ safelink_id: created.session.safelink_id }),
  });
  assert.equal(loginExpired.status, 401);
});

test("Stage 1: advisor logout, password change, password reset, and deactivation revoke existing tokens", async () => {
  const passwordHash = await bcrypt.hash("OldPassword123!", 10);
  const adv: AdvisorRecord = {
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
  assert.equal(loginRes1.status, 200);
  const { token: token1 } = await loginRes1.json();

  const okRes1 = await fetch(`${baseUrl}/test-advisor/protected`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  assert.equal(okRes1.status, 200);

  // 2. Logout revokes token1
  const logoutRes = await fetch(`${baseUrl}/test-advisor/logout`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token1}` },
  });
  assert.equal(logoutRes.status, 200);

  const rejectedAfterLogout = await fetch(`${baseUrl}/test-advisor/protected`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  assert.equal(rejectedAfterLogout.status, 401);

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
  assert.equal(changePwdRes.status, 200);

  const rejectedAfterPwdChange = await fetch(
    `${baseUrl}/test-advisor/protected`,
    {
      headers: { Authorization: `Bearer ${token2}` },
    },
  );
  assert.equal(rejectedAfterPwdChange.status, 401);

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

  const deactivateRes = await fetch(
    `${baseUrl}/test-advisor/ADV-TEST-01/active`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: false }),
    },
  );
  assert.equal(deactivateRes.status, 200);

  const rejectedAfterDeactivate = await fetch(
    `${baseUrl}/test-advisor/protected`,
    {
      headers: { Authorization: `Bearer ${token3}` },
    },
  );
  assert.equal(rejectedAfterDeactivate.status, 403);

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
  assert.equal(resetRes.status, 200);

  const rejectedAfterReset = await fetch(`${baseUrl}/test-advisor/protected`, {
    headers: { Authorization: `Bearer ${token4}` },
  });
  assert.equal(rejectedAfterReset.status, 401);

  // 6. Legacy token without token_version still works when advisor token_version === 0
  adv.token_version = 0;
  const legacyToken = jwt.sign(
    { advisor_id: "ADV-TEST-01", role: "advisor" },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );
  const legacyRes = await fetch(`${baseUrl}/test-advisor/protected`, {
    headers: { Authorization: `Bearer ${legacyToken}` },
  });
  assert.equal(legacyRes.status, 200);
});
