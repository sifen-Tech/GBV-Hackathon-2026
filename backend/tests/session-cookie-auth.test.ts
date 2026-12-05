import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Session } from "../src/models/Session";
import Conversation from "../src/models/Conversation";
import app from "../src/app";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-session-cookie-secret";
process.env.FRONTEND_ORIGINS = "https://app.safelink.test";

type SessionRecord = {
  safelink_id: string;
  language: "en" | "am" | "om";
  password_hash: string | null;
  token_version: number;
  revoked_at: Date | null;
  expires_at: Date;
  consent_accepted_at: Date | null;
  created_at: Date;
  save: () => Promise<void>;
};

const sessionStore = new Map<string, SessionRecord>();
const conversationUpdates: Array<{
  filter: { session_id: string };
  update: { $set: { hidden_for_user: boolean } };
}> = [];
let server: http.Server;
let baseUrl = "";
const origin = "https://app.safelink.test";

function queryResult<T>(value: T | null) {
  return {
    select: async (_fields: string) => value,
    then: (
      onFulfilled?: (result: T | null) => unknown,
      onRejected?: (error: unknown) => unknown,
    ) => Promise.resolve(value).then(onFulfilled, onRejected),
  };
}

(Session as any).exists = async (filter: { safelink_id?: string }) =>
  filter.safelink_id && sessionStore.has(filter.safelink_id)
    ? { _id: filter.safelink_id }
    : null;

(Session as any).create = async (data: Partial<SessionRecord>) => {
  const record: SessionRecord = {
    safelink_id: data.safelink_id!,
    language: data.language ?? "en",
    password_hash: data.password_hash ?? null,
    token_version: data.token_version ?? 0,
    revoked_at: data.revoked_at ?? null,
    expires_at: data.expires_at!,
    consent_accepted_at: data.consent_accepted_at ?? null,
    created_at: new Date(),
    save: async () => {
      sessionStore.set(record.safelink_id, record);
    },
  };
  sessionStore.set(record.safelink_id, record);
  return record;
};

(Session as any).findOne = (filter: { safelink_id?: string }) =>
  queryResult(
    filter.safelink_id ? sessionStore.get(filter.safelink_id) ?? null : null,
  );

(Conversation as any).updateMany = async (
  filter: { session_id: string },
  update: { $set: { hidden_for_user: boolean } },
) => {
  conversationUpdates.push({ filter, update });
  return { modifiedCount: 0 };
};

test.before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind test server");
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

test.beforeEach(() => {
  sessionStore.clear();
  conversationUpdates.length = 0;
});

function cookieValue(response: Response, cookieName: string): string {
  const cookieHeader = response.headers.get("set-cookie") ?? "";
  const match = cookieHeader.match(new RegExp(`${cookieName}=([^;,]+)`));
  assert.ok(match, `${cookieName} cookie should be present`);
  return decodeURIComponent(match[1]);
}

function cookies(response: Response): string {
  return [
    `__Host-safelink_session=${encodeURIComponent(
      cookieValue(response, "__Host-safelink_session"),
    )}`,
    `__Host-safelink_csrf=${encodeURIComponent(
      cookieValue(response, "__Host-safelink_csrf"),
    )}`,
  ].join("; ");
}

function authHeaders(response: Response): Record<string, string> {
  return { Origin: origin, Cookie: cookies(response) };
}

function csrfHeaders(response: Response): Record<string, string> {
  return {
    ...authHeaders(response),
    "X-CSRF-Token": cookieValue(response, "__Host-safelink_csrf"),
  };
}

async function createSession(
  language: "en" | "am" | "om" = "en",
  consentAccepted = true,
) {
  const response = await fetch(`${baseUrl}/session/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ language, consentAccepted }),
  });
  assert.equal(response.status, 201);
  return { response, body: await response.json() };
}

test("session creation requires explicit consent and records acceptance", async () => {
  const missingConsent = await fetch(`${baseUrl}/session/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ language: "en" }),
  });
  assert.equal(missingConsent.status, 400);
  assert.equal((await missingConsent.json()).code, "CONSENT_REQUIRED");
  assert.equal(missingConsent.headers.get("set-cookie"), null);
  assert.equal(sessionStore.size, 0);

  const declined = await fetch(`${baseUrl}/session/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ language: "en", consentAccepted: false }),
  });
  assert.equal(declined.status, 400);
  assert.equal((await declined.json()).code, "CONSENT_REQUIRED");
  assert.equal(declined.headers.get("set-cookie"), null);
  assert.equal(sessionStore.size, 0);

  const accepted = await createSession("en", true);
  const acceptedSession = sessionStore.get(accepted.body.session.safelink_id);
  assert.ok(acceptedSession?.consent_accepted_at instanceof Date);
  assert.ok(Date.now() - acceptedSession.consent_accepted_at.getTime() < 5_000);
});

test("session creation and valid cookie authenticate only the matching SafeLink session", async () => {
  const first = await createSession("en");
  const second = await createSession("am");

  assert.match(first.body.session.safelink_id, /^SL-[A-F0-9]{8}$/);
  assert.equal("token" in first.body, false);
  assert.equal(typeof first.body.csrfToken, "string");
  assert.match(
    first.response.headers.get("set-cookie") ?? "",
    /__Host-safelink_session=.*HttpOnly/,
  );
  assert.match(first.response.headers.get("set-cookie") ?? "", /Secure/);
  assert.match(first.response.headers.get("set-cookie") ?? "", /SameSite=None/);
  const setCookieHeader = first.response.headers.get("set-cookie") ?? "";
  const sessionMaxAge = setCookieHeader.match(
    /__Host-safelink_session=[^;,]+;[^,]*Max-Age=(\d+)/,
  )?.[1];
  const csrfMaxAge = setCookieHeader.match(
    /__Host-safelink_csrf=[^;,]+;[^,]*Max-Age=(\d+)/,
  )?.[1];
  assert.ok(sessionMaxAge);
  assert.equal(csrfMaxAge, sessionMaxAge);

  const valid = await fetch(
    `${baseUrl}/session/${first.body.session.safelink_id}`,
    { headers: authHeaders(first.response) },
  );
  assert.equal(valid.status, 200);

  const unauthenticated = await fetch(
    `${baseUrl}/session/${first.body.session.safelink_id}`,
    { headers: { Origin: origin } },
  );
  assert.equal(unauthenticated.status, 401);

  const crossUser = await fetch(
    `${baseUrl}/session/${first.body.session.safelink_id}`,
    { headers: authHeaders(second.response) },
  );
  assert.equal(crossUser.status, 403);
});

test("expired sessions are rejected from cookie authentication and login", async () => {
  const created = await createSession();
  const sessionId = created.body.session.safelink_id;
  sessionStore.get(sessionId)!.expires_at = new Date(Date.now() - 60_000);

  const privateRead = await fetch(`${baseUrl}/session/${sessionId}`, {
    headers: authHeaders(created.response),
  });
  assert.equal(privateRead.status, 401);

  const login = await fetch(`${baseUrl}/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ safelink_id: sessionId }),
  });
  assert.equal(login.status, 401);
});

test("revoked sessions reject existing cookies and future login", async () => {
  const created = await createSession();
  const sessionId = created.body.session.safelink_id;

  const revoke = await fetch(`${baseUrl}/session/me`, {
    method: "DELETE",
    headers: csrfHeaders(created.response),
  });
  assert.equal(revoke.status, 200);
  assert.deepEqual(conversationUpdates, [
    {
      filter: { session_id: sessionId },
      update: { $set: { hidden_for_user: true } },
    },
  ]);

  const privateRead = await fetch(`${baseUrl}/session/${sessionId}`, {
    headers: authHeaders(created.response),
  });
  assert.equal(privateRead.status, 401);

  const login = await fetch(`${baseUrl}/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ safelink_id: sessionId }),
  });
  assert.equal(login.status, 401);
});

test("logout invalidates the old token version while allowing a fresh login", async () => {
  const created = await createSession();
  const sessionId = created.body.session.safelink_id;

  const logout = await fetch(`${baseUrl}/session/logout`, {
    method: "POST",
    headers: csrfHeaders(created.response),
  });
  assert.equal(logout.status, 200);

  const oldToken = await fetch(`${baseUrl}/session/${sessionId}`, {
    headers: authHeaders(created.response),
  });
  assert.equal(oldToken.status, 401);

  const login = await fetch(`${baseUrl}/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ safelink_id: sessionId }),
  });
  assert.equal(login.status, 200);

  const freshToken = await fetch(`${baseUrl}/session/${sessionId}`, {
    headers: authHeaders(login),
  });
  assert.equal(freshToken.status, 200);
});

test("state-changing session endpoints require the trusted origin and CSRF token", async () => {
  const created = await createSession();

  const missingCsrf = await fetch(`${baseUrl}/session/logout`, {
    method: "POST",
    headers: authHeaders(created.response),
  });
  assert.equal(missingCsrf.status, 403);

  const untrustedOrigin = await fetch(`${baseUrl}/session/logout`, {
    method: "POST",
    headers: {
      Cookie: cookies(created.response),
      Origin: "https://attacker.example",
      "X-CSRF-Token": cookieValue(created.response, "__Host-safelink_csrf"),
    },
  });
  assert.equal(untrustedOrigin.status, 403);
});
