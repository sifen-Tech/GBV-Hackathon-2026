import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import { Session } from "../src/models/Session";
import Advisor from "../src/models/Advisor";
import Conversation from "../src/models/Conversation";
import app from "../src/app";
import { getAllowedFrontendOrigins } from "../src/config/allowedOrigins";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-conversation-session-secret";
process.env.FRONTEND_ORIGINS =
  "https://app.safelink.test,http://localhost:5173";

type SessionRecord = {
  safelink_id: string;
  token_version: number;
  revoked_at: Date | null;
  expires_at: Date;
  save: () => Promise<void>;
};

type ConversationRecord = {
  conversation_id: string;
  session_id: string;
  advisor_id: string;
  advisor_type: string;
  hidden_for_user: boolean;
  hidden_for_advisor: boolean;
  messages: Array<Record<string, unknown>>;
  recommendation: null;
  suggested_advisor_types: string[];
  urgent: boolean;
  created_at: Date;
  save: () => Promise<void>;
};

type AdvisorRecord = {
  advisor_id: string;
  active: boolean;
  token_version: number;
};

const sessionStore = new Map<string, SessionRecord>();
const conversationStore = new Map<string, ConversationRecord>();
const advisorStore = new Map<string, AdvisorRecord>();
let server: http.Server;
let baseUrl = "";
const origin = "https://app.safelink.test";

function queryResult<T>(value: T | null) {
  return {
    select: async (_fields: string) => value,
    sort: async (_sort: Record<string, number>) => value,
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
    token_version: data.token_version ?? 0,
    revoked_at: data.revoked_at ?? null,
    expires_at: data.expires_at!,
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

(Advisor as any).findOne = (filter: { advisor_id?: string }) =>
  queryResult(
    filter.advisor_id ? advisorStore.get(filter.advisor_id) ?? null : null,
  );

const matches = (record: ConversationRecord, filter: Record<string, any>) =>
  Object.entries(filter).every(([key, value]) => {
    if (
      value &&
      typeof value === "object" &&
      "$ne" in value
    ) {
      return record[key as keyof ConversationRecord] !== value.$ne;
    }
    return record[key as keyof ConversationRecord] === value;
  });

(Conversation as any).create = async (data: Partial<ConversationRecord>) => {
  const record: ConversationRecord = {
    conversation_id: data.conversation_id!,
    session_id: data.session_id!,
    advisor_id: data.advisor_id!,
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

(Conversation as any).findOne = (filter: Record<string, any>) =>
  queryResult(
    [...conversationStore.values()].find((record) =>
      matches(record, filter),
    ) ?? null,
  );

(Conversation as any).find = (filter: Record<string, any>) => ({
  sort: async (_sort: Record<string, number>) =>
    [...conversationStore.values()].filter((record) => matches(record, filter)),
});

(Conversation as any).updateMany = async (
  filter: Record<string, any>,
  update: { $set: Record<string, unknown> },
) => {
  const updated = [...conversationStore.values()].filter((record) => {
    if (filter.conversation_id?.$in) {
      return (
        filter.conversation_id.$in.includes(record.conversation_id) &&
        record.advisor_id === filter.advisor_id &&
        (filter.hidden_for_advisor?.$ne === undefined ||
          record.hidden_for_advisor !== filter.hidden_for_advisor.$ne)
      );
    }
    return matches(record, filter);
  });
  for (const record of updated) {
    Object.assign(record, update.$set);
  }
  return { modifiedCount: updated.length };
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
  conversationStore.clear();
  advisorStore.clear();
});

test("credentialed CORS reflects configured origins and handles preflight safely", async () => {
  const configuredOrigins = process.env.FRONTEND_ORIGINS;
  process.env.FRONTEND_ORIGINS = `${configuredOrigins},*`;

  try {
    assert.deepEqual(getAllowedFrontendOrigins(), [
      "https://app.safelink.test",
      "http://localhost:5173",
    ]);

    const preflight = await fetch(
      `${baseUrl}/api/conversations/session/SL-OWNER/all`,
      {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:5173",
          "Access-Control-Request-Method": "GET",
          "Access-Control-Request-Headers": "content-type",
        },
      },
    );
    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers.get("access-control-allow-origin"),
      "http://localhost:5173",
    );
    assert.equal(
      preflight.headers.get("access-control-allow-credentials"),
      "true",
    );
    assert.match(
      preflight.headers.get("access-control-allow-headers") ?? "",
      /content-type/i,
    );

    const productionOriginResponse = await fetch(`${baseUrl}/health`, {
      headers: { Origin: "https://app.safelink.test" },
    });
    assert.equal(
      productionOriginResponse.headers.get("access-control-allow-origin"),
      "https://app.safelink.test",
    );
    assert.equal(
      productionOriginResponse.headers.get("access-control-allow-credentials"),
      "true",
    );

    const rejectedPreflight = await fetch(
      `${baseUrl}/api/conversations/session/SL-OWNER/all`,
      {
        method: "OPTIONS",
        headers: {
          Origin: "https://attacker.example",
          "Access-Control-Request-Method": "GET",
        },
      },
    );
    assert.equal(
      rejectedPreflight.headers.get("access-control-allow-origin"),
      null,
    );
    assert.equal(
      rejectedPreflight.headers.get("access-control-allow-credentials"),
      null,
    );

    const rejectedConversationRead = await fetch(
      `${baseUrl}/api/conversations/session/SL-OWNER/all`,
      { headers: { Origin: "https://attacker.example" } },
    );
    assert.equal(rejectedConversationRead.status, 403);
    assert.equal(
      rejectedConversationRead.headers.get("access-control-allow-origin"),
      null,
    );
  } finally {
    process.env.FRONTEND_ORIGINS = configuredOrigins;
  }
});

function cookieValue(response: Response, cookieName: string): string {
  const cookieHeader = response.headers.get("set-cookie") ?? "";
  const match = cookieHeader.match(new RegExp(`${cookieName}=([^;,]+)`));
  assert.ok(match, `${cookieName} cookie should be present`);
  return decodeURIComponent(match[1]);
}

function requestHeaders(response: Response): Record<string, string> {
  return {
    Origin: origin,
    Cookie: [
      `__Host-safelink_session=${encodeURIComponent(
        cookieValue(response, "__Host-safelink_session"),
      )}`,
      `__Host-safelink_csrf=${encodeURIComponent(
        cookieValue(response, "__Host-safelink_csrf"),
      )}`,
    ].join("; "),
    "X-CSRF-Token": cookieValue(response, "__Host-safelink_csrf"),
  };
}

function sessionCookie(response: Response): string {
  return `__Host-safelink_session=${encodeURIComponent(
    cookieValue(response, "__Host-safelink_session"),
  )}`;
}

async function createSession() {
  const response = await fetch(`${baseUrl}/session/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ language: "en", consentAccepted: true }),
  });
  assert.equal(response.status, 201);
  return { response, body: await response.json() };
}

function advisorToken(advisor_id: string): string {
  return jwt.sign(
    { advisor_id, role: "advisor", token_version: 0 },
    process.env.JWT_SECRET!,
  );
}

test("user conversation creation and reads use only the authenticated session", async () => {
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
  assert.equal(missingCsrf.status, 403);

  const untrustedOrigin = await fetch(
    `${baseUrl}/api/conversations/request/medical`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(owner.response),
        Origin: "https://attacker.example",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
  );
  assert.equal(untrustedOrigin.status, 403);

  const mismatchedSession = await fetch(
    `${baseUrl}/api/conversations/request/medical`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        session_id: other.body.session.safelink_id,
      }),
    },
  );
  assert.equal(mismatchedSession.status, 403);

  const createOwnerConversation = await fetch(
    `${baseUrl}/api/conversations/request/medical`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
  );
  assert.equal(createOwnerConversation.status, 201);
  const ownerConversationBody = await createOwnerConversation.json();
  const ownerConversation = ownerConversationBody.conversation;
  assert.equal(ownerConversation.session_id, owner.body.session.safelink_id);

  const createOtherConversation = await fetch(
    `${baseUrl}/api/conversations/request/medical`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(other.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
  );
  assert.equal(createOtherConversation.status, 201);
  const otherConversation = (await createOtherConversation.json()).conversation;

  const ownSessionList = await fetch(
    `${baseUrl}/api/conversations/session/${owner.body.session.safelink_id}/all`,
    { headers: requestHeaders(owner.response) },
  );
  assert.equal(ownSessionList.status, 200);
  assert.equal(ownSessionList.headers.get("access-control-allow-origin"), origin);
  assert.equal(
    ownSessionList.headers.get("access-control-allow-credentials"),
    "true",
  );
  assert.equal((await ownSessionList.json()).conversations.length, 1);

  const crossSessionList = await fetch(
    `${baseUrl}/api/conversations/session/${other.body.session.safelink_id}/all`,
    { headers: requestHeaders(owner.response) },
  );
  assert.equal(crossSessionList.status, 404);

  const crossSessionRead = await fetch(
    `${baseUrl}/api/conversations/${otherConversation.conversation_id}`,
    { headers: requestHeaders(owner.response) },
  );
  assert.equal(crossSessionRead.status, 404);

  const ownRead = await fetch(
    `${baseUrl}/api/conversations/${ownerConversation.conversation_id}`,
    { headers: requestHeaders(owner.response) },
  );
  assert.equal(ownRead.status, 200);
});

test("advisor conversation reads require the assigned active advisor", async () => {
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
  const conversation = await (Conversation as any).create({
    conversation_id: "CONV-ADVISOR-ONE",
    session_id: "SL-OWNER",
    advisor_id: "ADV-ONE",
    advisor_type: "general",
  });

  const crossAdvisorRead = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}`,
    {
      headers: {
        Authorization: `Bearer ${advisorToken("ADV-TWO")}`,
      },
    },
  );
  assert.equal(crossAdvisorRead.status, 404);

  const assignedAdvisorRead = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}`,
    {
      headers: {
        Authorization: `Bearer ${advisorToken("ADV-ONE")}`,
      },
    },
  );
  assert.equal(assignedAdvisorRead.status, 200);

  const aliasCrossAdvisorRead = await fetch(
    `${baseUrl}/api/advisors/conversation/${conversation.conversation_id}`,
    {
      headers: {
        Authorization: `Bearer ${advisorToken("ADV-TWO")}`,
      },
    },
  );
  assert.equal(aliasCrossAdvisorRead.status, 404);

  const aliasAssignedRead = await fetch(
    `${baseUrl}/api/advisor/conversation/${conversation.conversation_id}`,
    {
      headers: {
        Authorization: `Bearer ${advisorToken("ADV-ONE")}`,
      },
    },
  );
  assert.equal(aliasAssignedRead.status, 200);
});

test("expired advisor JWTs are rejected by protected conversation routes", async () => {
  advisorStore.set("ADV-EXPIRED", {
    advisor_id: "ADV-EXPIRED",
    active: true,
    token_version: 0,
  });
  const expiredToken = jwt.sign(
    {
      advisor_id: "ADV-EXPIRED",
      role: "advisor",
      token_version: 0,
      exp: Math.floor(Date.now() / 1000) - 60,
    },
    process.env.JWT_SECRET!,
  );

  const response = await fetch(`${baseUrl}/api/conversations/pending`, {
    headers: { Authorization: `Bearer ${expiredToken}` },
  });

  assert.equal(response.status, 401);
});

test("CSRF token bootstrap restores a token after a page reload", async () => {
  const session = await createSession();

  const csrfBootstrap = await fetch(`${baseUrl}/session/csrf`, {
    headers: {
      Origin: origin,
      Cookie: sessionCookie(session.response),
    },
  });
  assert.equal(csrfBootstrap.status, 200);
  const csrfBody = await csrfBootstrap.json();
  assert.equal(typeof csrfBody.csrfToken, "string");
  assert.equal(
    cookieValue(csrfBootstrap, "__Host-safelink_csrf"),
    csrfBody.csrfToken,
  );

  const request = await fetch(
    `${baseUrl}/api/conversations/request/medical`,
    {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: `${sessionCookie(session.response)}; __Host-safelink_csrf=${encodeURIComponent(csrfBody.csrfToken)}`,
        "X-CSRF-Token": csrfBody.csrfToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
  );

  assert.equal(request.status, 201);
});

test("legacy advisor mutation routes enforce assignment under both aliases", async () => {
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
  const conversation = await (Conversation as any).create({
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

  const postMessage = await fetch(
    `${baseUrl}/api/advisor/conversation/${id}/message`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ sender: "user", text: "Not authorized" }),
    },
  );
  assert.equal(postMessage.status, 404);

  const editMessage = await fetch(
    `${baseUrl}/api/advisors/conversation/${id}/message/0`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({ text: "Not authorized" }),
    },
  );
  assert.equal(editMessage.status, 404);

  const clear = await fetch(
    `${baseUrl}/api/advisor/conversation/${id}/clear`,
    { method: "POST", headers },
  );
  assert.equal(clear.status, 404);

  const remove = await fetch(`${baseUrl}/api/advisors/conversation/${id}`, {
    method: "DELETE",
    headers,
  });
  assert.equal(remove.status, 404);

  const suggest = await fetch(
    `${baseUrl}/api/advisor/conversation/${id}/suggest`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({ types: ["legal"] }),
    },
  );
  assert.equal(suggest.status, 404);
});

test("message operations derive sender and restrict edits and deletes to the author", async () => {
  const owner = await createSession();
  const other = await createSession();
  const ownerId = owner.body.session.safelink_id;
  const otherId = other.body.session.safelink_id;
  const conversation = await (Conversation as any).create({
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

  const crossUserMutation = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(other.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sender: "advisor", text: "Not authorized" }),
    },
  );
  assert.equal(crossUserMutation.status, 404);
  assert.equal(conversation.session_id, ownerId);
  assert.notEqual(conversation.session_id, otherId);

  const spoofedSender = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sender: "advisor", text: "User message" }),
    },
  );
  assert.equal(spoofedSender.status, 200);
  const spoofedBody = await spoofedSender.json();
  assert.equal(
    spoofedBody.conversation.messages.at(-1).sender,
    "user",
  );

  const editOtherParticipant = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-ADVISOR`,
    {
      method: "PATCH",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: "Attempted edit" }),
    },
  );
  assert.equal(editOtherParticipant.status, 403);

  const editOwnMessage = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-USER`,
    {
      method: "PATCH",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: "Updated user message" }),
    },
  );
  assert.equal(editOwnMessage.status, 200);

  const deleteOtherParticipant = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-ADVISOR`,
    {
      method: "DELETE",
      headers: requestHeaders(owner.response),
    },
  );
  assert.equal(deleteOtherParticipant.status, 403);

  const deleteOwnMessage = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message/MSG-USER`,
    {
      method: "DELETE",
      headers: requestHeaders(owner.response),
    },
  );
  assert.equal(deleteOwnMessage.status, 200);
});

test("advisor messages, recommendations, visibility, and receipts are assignment-scoped", async () => {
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
  const conversation = await (Conversation as any).create({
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

  const crossAdvisorPost = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message`,
    {
      method: "POST",
      headers: { ...advisorTwo, "Content-Type": "application/json" },
      body: JSON.stringify({ sender: "user", text: "Not authorized" }),
    },
  );
  assert.equal(crossAdvisorPost.status, 404);

  const advisorPost = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message`,
    {
      method: "POST",
      headers: { ...advisorOne, "Content-Type": "application/json" },
      body: JSON.stringify({ sender: "user", text: "Advisor response" }),
    },
  );
  assert.equal(advisorPost.status, 200);
  assert.equal(
    (await advisorPost.json()).conversation.messages.at(-1).sender,
    "advisor",
  );

  const crossAdvisorRecommendation = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/recommend`,
    {
      method: "POST",
      headers: { ...advisorTwo, "Content-Type": "application/json" },
      body: JSON.stringify({
        facility_id: "FAC-1",
        facility_name: "Facility",
        location: "Location",
        contact: "Contact",
        notes: "Notes",
      }),
    },
  );
  assert.equal(crossAdvisorRecommendation.status, 404);

  const spoofedViewer = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/seen`,
    {
      method: "PATCH",
      headers: {
        ...advisorOne,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ viewer: "user" }),
    },
  );
  assert.equal(spoofedViewer.status, 200);
  assert.ok(conversation.messages[0].seen_at);
  assert.equal(conversation.messages[1].seen_at, null);
});

test("admins and anonymous callers do not receive ordinary conversation access", async () => {
  const conversation = await (Conversation as any).create({
    conversation_id: "CONV-NO-ADMIN-FALLBACK",
    session_id: "SL-OWNER",
    advisor_id: "ADV-ONE",
    advisor_type: "general",
  });

  const anonymous = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}`,
  );
  assert.equal(anonymous.status, 403);
  const anonymousPending = await fetch(
    `${baseUrl}/api/conversations/pending`,
  );
  assert.equal(anonymousPending.status, 401);

  const adminToken = jwt.sign(
    { admin_id: "ADMIN-1", role: "admin" },
    process.env.JWT_SECRET!,
  );
  const adminRead = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}`,
    {
      headers: { Authorization: `Bearer ${adminToken}` },
    },
  );
  assert.equal(adminRead.status, 403);
});

test("bulk message operations stay author-scoped and survivor clearing hides the conversation", async () => {
  const owner = await createSession();
  const conversation = await (Conversation as any).create({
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

  const mixedBulk = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/messages/bulk`,
    {
      method: "DELETE",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message_ids: ["MSG-USER-1", "MSG-ADVISOR-1"] }),
    },
  );
  assert.equal(mixedBulk.status, 403);
  assert.equal(conversation.messages[0].deleted, false);

  const ownBulk = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/messages/bulk`,
    {
      method: "DELETE",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ message_ids: ["MSG-USER-1"] }),
    },
  );
  assert.equal(ownBulk.status, 200);
  assert.equal(conversation.messages[0].deleted, true);
  assert.equal(conversation.messages[1].deleted, false);

  const addUserMessage = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/message`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text: "Another user message" }),
    },
  );
  assert.equal(addUserMessage.status, 200);

  const messagesBeforeClear = structuredClone(conversation.messages);
  const clearOwnMessages = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/messages`,
    {
      method: "DELETE",
      headers: requestHeaders(owner.response),
    },
  );
  assert.equal(clearOwnMessages.status, 200);
  assert.equal(conversation.hidden_for_user, true);
  assert.deepEqual(conversation.messages, messagesBeforeClear);
});

test("survivor clear hides only their view and preserves advisor history", async () => {
  const owner = await createSession();
  const ownerId = owner.body.session.safelink_id;
  advisorStore.set("ADV-ASSIGNED", {
    advisor_id: "ADV-ASSIGNED",
    active: true,
    token_version: 0,
  });

  const conversation = await (Conversation as any).create({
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

  const clear = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}/messages`,
    {
      method: "DELETE",
      headers: requestHeaders(owner.response),
    },
  );

  assert.equal(clear.status, 200);
  assert.equal(conversation.hidden_for_user, true);
  assert.equal(conversation.hidden_for_advisor, false);
  assert.deepEqual(conversation.messages, originalMessages);
  assert.equal(conversation.urgent, true);

  const userList = await fetch(
    `${baseUrl}/api/conversations/session/${ownerId}/all`,
    { headers: requestHeaders(owner.response) },
  );
  assert.equal(userList.status, 200);
  assert.deepEqual((await userList.json()).conversations, []);

  const userRead = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}`,
    { headers: requestHeaders(owner.response) },
  );
  assert.equal(userRead.status, 404);

  const advisorRead = await fetch(
    `${baseUrl}/api/conversations/${conversation.conversation_id}`,
    {
      headers: {
        Authorization: `Bearer ${advisorToken("ADV-ASSIGNED")}`,
      },
    },
  );
  assert.equal(advisorRead.status, 200);
  const advisorBody = await advisorRead.json();
  assert.deepEqual(advisorBody.conversation.messages, originalMessages);

  const newSupportRequest = await fetch(
    `${baseUrl}/api/conversations/request/medical`,
    {
      method: "POST",
      headers: {
        ...requestHeaders(owner.response),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
  );
  assert.equal(newSupportRequest.status, 201);
  const newConversation = (await newSupportRequest.json()).conversation;
  assert.notEqual(newConversation.conversation_id, conversation.conversation_id);
  assert.equal(newConversation.session_id, ownerId);
  assert.equal(conversation.hidden_for_user, true);
  assert.deepEqual(conversation.messages, originalMessages);
});

test("advisor hide and bulk hide operations are scoped to that advisor's assignment", async () => {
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
  const first = await (Conversation as any).create({
    conversation_id: "CONV-HIDE-ONE",
    session_id: "SL-ONE",
    advisor_id: "ADV-ONE",
    advisor_type: "general",
  });
  const second = await (Conversation as any).create({
    conversation_id: "CONV-HIDE-TWO",
    session_id: "SL-TWO",
    advisor_id: "ADV-TWO",
    advisor_type: "general",
  });
  const advisorOne = {
    Authorization: `Bearer ${advisorToken("ADV-ONE")}`,
    "Content-Type": "application/json",
  };

  const crossHide = await fetch(
    `${baseUrl}/api/conversations/${second.conversation_id}/advisor`,
    {
      method: "DELETE",
      headers: advisorOne,
    },
  );
  assert.equal(crossHide.status, 404);
  assert.equal(second.hidden_for_advisor, false);

  const ownHide = await fetch(
    `${baseUrl}/api/conversations/${first.conversation_id}/advisor`,
    {
      method: "DELETE",
      headers: advisorOne,
    },
  );
  assert.equal(ownHide.status, 200);
  assert.equal(first.hidden_for_advisor, true);

  const bulkHide = await fetch(`${baseUrl}/api/conversations/chats/bulk`, {
    method: "DELETE",
    headers: advisorOne,
    body: JSON.stringify({
      conversation_ids: [first.conversation_id, second.conversation_id],
    }),
  });
  assert.equal(bulkHide.status, 200);
  assert.equal(second.hidden_for_advisor, false);
});
