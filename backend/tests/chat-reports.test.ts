import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import jwt from "jsonwebtoken";
import app from "../src/app";
import { Admin } from "../src/models/Admin";
import AdminAdvisorConversation from "../src/models/AdminAdvisorConversation";
import Advisor from "../src/models/Advisor";
import { ChatReport } from "../src/models/ChatReport";
import Conversation from "../src/models/Conversation";
import { Session } from "../src/models/Session";
import { encryptString } from "../src/services/crypto/encryptionService";
import { registerSocketHandlers } from "../src/socketHandlers";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-chat-reports-secret";
process.env.CONVERSATION_ENCRYPTION_KEY =
  process.env.CONVERSATION_ENCRYPTION_KEY || "0123456789abcdef".repeat(4);
process.env.FRONTEND_ORIGINS =
  "https://app.safelink.test,http://localhost:5173";

const secret = process.env.JWT_SECRET!;

const sessionStore = new Map<string, any>();
const advisorStore = new Map<string, any>();
const adminStore = new Map<string, any>();
const conversationStore = new Map<string, any>();
const chatReportStore = new Map<string, any>();

let server: http.Server;
let baseUrl = "";

function makeQuery<T>(value: T) {
  return {
    select: () => makeQuery(value),
    sort: () => makeQuery(value),
    lean: async () => value,
    then: (
      onFulfilled?: (v: T) => unknown,
      onRejected?: (e: unknown) => unknown,
    ) => Promise.resolve(value).then(onFulfilled, onRejected),
  };
}

function matchesFilter(doc: Record<string, any>, filter: Record<string, any> = {}): boolean {
  for (const [k, v] of Object.entries(filter)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if ("$in" in v && Array.isArray(v.$in)) {
        if (!v.$in.includes(doc[k])) return false;
        continue;
      }
    }
    if (doc[k] !== v) return false;
  }
  return true;
}

function signToken(payload: Record<string, unknown>): string {
  return jwt.sign(payload, secret, { expiresIn: "1h" });
}

test.before(async () => {
  (Session as any).findOne = (filter: { safelink_id?: string }) =>
    makeQuery(
      filter.safelink_id ? sessionStore.get(filter.safelink_id) ?? null : null,
    );

  (Advisor as any).findOne = (filter: { advisor_id?: string }) =>
    makeQuery(
      filter.advisor_id ? advisorStore.get(filter.advisor_id) ?? null : null,
    );

  (Advisor as any).find = (filter: Record<string, any> = {}) => {
    const ids = filter?.advisor_id?.$in;
    const rows = Array.isArray(ids)
      ? ids.map((id) => advisorStore.get(id)).filter(Boolean)
      : Array.from(advisorStore.values());
    return makeQuery(rows);
  };

  (Advisor as any).updateOne = async (
    filter: { advisor_id?: string },
    update: { $set?: Record<string, unknown>; $inc?: Record<string, number> },
  ) => {
    const existing = filter.advisor_id
      ? advisorStore.get(filter.advisor_id)
      : null;
    if (!existing) return { modifiedCount: 0 };
    if (update.$set) Object.assign(existing, update.$set);
    if (update.$inc) {
      for (const [k, delta] of Object.entries(update.$inc)) {
        existing[k] = (existing[k] ?? 0) + delta;
      }
    }
    return { modifiedCount: 1 };
  };

  (Admin as any).findOne = (filter: { admin_id?: string }) =>
    makeQuery(filter.admin_id ? adminStore.get(filter.admin_id) ?? null : null);

  (Conversation as any).findOne = (filter: { conversation_id?: string }) =>
    makeQuery(
      filter.conversation_id
        ? conversationStore.get(filter.conversation_id) ?? null
        : null,
    );

  (Conversation as any).updateOne = async (
    filter: { conversation_id?: string },
    update: { $set?: Record<string, unknown> },
  ) => {
    const existing = filter.conversation_id
      ? conversationStore.get(filter.conversation_id)
      : null;
    if (!existing) return { modifiedCount: 0 };
    if (update.$set) Object.assign(existing, update.$set);
    return { modifiedCount: 1 };
  };

  (ChatReport as any).create = async (data: Record<string, any>) => {
    const now = new Date();
    const record: Record<string, any> = {
      ...data,
      _id: `mongo-${chatReportStore.size + 1}`,
      created_at: now,
      updated_at: now,
      toObject() {
        return { ...this };
      },
      async save() {
        this.updated_at = new Date();
        chatReportStore.set(this.report_id, this);
        return this;
      },
    };
    chatReportStore.set(record.report_id, record);
    return record;
  };

  (ChatReport as any).findOne = (filter: Record<string, any> = {}) => {
    const found =
      Array.from(chatReportStore.values()).find((doc) =>
        matchesFilter(doc, filter),
      ) ?? null;
    return makeQuery(found);
  };

  (ChatReport as any).findById = async (id: string) =>
    Array.from(chatReportStore.values()).find((doc) => doc._id === id) ?? null;

  (ChatReport as any).find = (filter: Record<string, any> = {}) => {
    const list = Array.from(chatReportStore.values())
      .filter((doc) => matchesFilter(doc, filter))
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    return makeQuery(list);
  };

  (ChatReport as any).countDocuments = async (filter: Record<string, any> = {}) =>
    Array.from(chatReportStore.values()).filter((doc) =>
      matchesFilter(doc, filter),
    ).length;

  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test.beforeEach(() => {
  sessionStore.clear();
  advisorStore.clear();
  adminStore.clear();
  conversationStore.clear();
  chatReportStore.clear();

  sessionStore.set("SL-2026-USER1", {
    safelink_id: "SL-2026-USER1",
    token_version: 0,
  });
  sessionStore.set("SL-2026-OUTSIDER", {
    safelink_id: "SL-2026-OUTSIDER",
    token_version: 0,
  });

  advisorStore.set("ADV-2026-001", {
    advisor_id: "ADV-2026-001",
    name: "Dr. Hana Tesfaye",
    email: "hana@safelink.org",
    type: "medical",
    active: true,
    token_version: 0,
  });

  adminStore.set("ADMIN-2026-001", {
    admin_id: "ADMIN-2026-001",
    token_version: 0,
  });

  const convoId = "CONV-TEST-001";
  conversationStore.set(convoId, {
    conversation_id: convoId,
    session_id: "SL-2026-USER1",
    advisor_id: "ADV-2026-001",
    advisor_type: "medical",
    urgent: false,
    hidden_for_user: false,
    hidden_for_advisor: false,
    blocked_by_advisor: false,
    created_at: new Date(),
    save: async function () {
      conversationStore.set(convoId, this);
    },
    messages: [
      {
        message_id: "MSG-U1",
        sender: "user",
        type: "text",
        text: encryptString("Hello, I need help.", convoId),
        timestamp: new Date(),
        deleted: false,
      },
      {
        message_id: "MSG-A1",
        sender: "advisor",
        type: "text",
        text: encryptString("Inappropriate remark from advisor", convoId),
        timestamp: new Date(),
        deleted: false,
      },
    ],
  });
});

test("Test 1: User reports advisor -> saved and visible in Admin Chat Reports with decrypted conversation", async () => {
  const userToken = signToken({
    sub: "SL-2026-USER1",
    id: "SL-2026-USER1",
    safelink_id: "SL-2026-USER1",
    role: "survivor",
    token_version: 0,
  });
  const adminToken = signToken({
    sub: "ADMIN-2026-001",
    id: "ADMIN-2026-001",
    admin_id: "ADMIN-2026-001",
    role: "admin",
    token_version: 0,
  });

  const submitRes = await fetch(`${baseUrl}/api/chat-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      conversation_id: "CONV-TEST-001",
      message_id: "MSG-A1",
      report_category: "Harassment",
      report_description: "Advisor used inappropriate language during chat.",
      evidence_note: "Occurred in second message.",
    }),
  });

  assert.equal(submitRes.status, 201);
  const submitData = (await submitRes.json()) as any;
  assert.equal(submitData.success, true);
  assert.ok(submitData.report.report_id);
  assert.equal(chatReportStore.size, 1);

  const adminListRes = await fetch(`${baseUrl}/api/chat-reports/admin`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminListRes.status, 200);
  const adminList = (await adminListRes.json()) as any;
  assert.equal(adminList.summary.total, 1);
  assert.equal(adminList.summary.pending, 1);
  assert.equal(adminList.reports[0].reporter_role, "user");
  assert.equal(adminList.reports[0].reported_user_role, "advisor");
  assert.equal(adminList.reports[0].reporter.privacy_protected, true);
  assert.equal(
    adminList.reports[0].reported_person.advisor_name,
    "Dr. Hana Tesfaye",
  );

  const detailRes = await fetch(
    `${baseUrl}/api/chat-reports/admin/${submitData.report.report_id}`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(detailRes.status, 200);
  const detail = (await detailRes.json()) as any;
  assert.equal(detail.conversation.messages.length, 2);
  assert.equal(
    detail.conversation.messages[1].text,
    "Inappropriate remark from advisor",
  );
  assert.equal(detail.conversation.messages[1].is_reported_message, true);
});

test("Test 2: Advisor reports user -> saved and visible in Admin Chat Reports", async () => {
  const advisorToken = signToken({
    sub: "ADV-2026-001",
    id: "ADV-2026-001",
    advisor_id: "ADV-2026-001",
    role: "advisor",
    token_version: 0,
  });
  const adminToken = signToken({
    sub: "ADMIN-2026-001",
    id: "ADMIN-2026-001",
    admin_id: "ADMIN-2026-001",
    role: "admin",
    token_version: 0,
  });

  const submitRes = await fetch(`${baseUrl}/api/chat-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${advisorToken}`,
    },
    body: JSON.stringify({
      conversation_id: "CONV-TEST-001",
      report_category: "Threats or intimidation",
      report_description: "The user sent threatening messages in this session.",
    }),
  });

  assert.equal(submitRes.status, 201);
  const submitData = (await submitRes.json()) as any;
  assert.equal(submitData.report.conversation_id, "CONV-TEST-001");

  const adminListRes = await fetch(
    `${baseUrl}/api/chat-reports/admin?reporter_role=advisor`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(adminListRes.status, 200);
  const adminList = (await adminListRes.json()) as any;
  assert.equal(adminList.reports.length, 1);
  assert.equal(adminList.reports[0].reporter_role, "advisor");
  assert.equal(adminList.reports[0].reported_user_role, "user");
  assert.equal(adminList.reports[0].reported_user_id, "SL-2026-USER1");
});

test("Test 3: Admin updates report status, admin notes, administrative action, and records history", async () => {
  const userToken = signToken({
    sub: "SL-2026-USER1",
    id: "SL-2026-USER1",
    safelink_id: "SL-2026-USER1",
    role: "survivor",
    token_version: 0,
  });
  const adminToken = signToken({
    sub: "ADMIN-2026-001",
    id: "ADMIN-2026-001",
    admin_id: "ADMIN-2026-001",
    role: "admin",
    token_version: 0,
  });

  const createRes = await fetch(`${baseUrl}/api/chat-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      conversation_id: "CONV-TEST-001",
      report_category: "Other",
      report_description: "Advisor failed to follow protocol and ended abruptly.",
    }),
  });
  const created = (await createRes.json()) as any;
  const reportId = created.report.report_id;

  const updateRes = await fetch(`${baseUrl}/api/chat-reports/admin/${reportId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      status: "resolved",
      administrative_action: "advisor_deactivated",
      admin_notes: "Verified misconduct in transcript and suspended advisor.",
      action_note: "Suspended advisor account after review.",
      assign_to_me: true,
    }),
  });

  assert.equal(updateRes.status, 200);
  const updated = (await updateRes.json()) as any;
  assert.equal(updated.report.status, "resolved");
  assert.equal(updated.report.administrative_action, "advisor_deactivated");
  assert.equal(updated.report.assigned_admin_id, "ADMIN-2026-001");
  assert.equal(
    updated.report.admin_notes,
    "Verified misconduct in transcript and suspended advisor.",
  );
  assert.equal(updated.report.action_history.length, 2);
  assert.equal(updated.report.action_history[1].to_status, "resolved");
  assert.equal(advisorStore.get("ADV-2026-001").active, false);
});

test("Test 4: Security - blocks unauthorized admin access, cross-conversation reporting, and duplicate reports", async () => {
  const userToken = signToken({
    sub: "SL-2026-USER1",
    id: "SL-2026-USER1",
    safelink_id: "SL-2026-USER1",
    role: "survivor",
    token_version: 0,
  });
  const outsiderToken = signToken({
    sub: "SL-2026-OUTSIDER",
    id: "SL-2026-OUTSIDER",
    safelink_id: "SL-2026-OUTSIDER",
    role: "survivor",
    token_version: 0,
  });
  const advisorToken = signToken({
    sub: "ADV-2026-001",
    id: "ADV-2026-001",
    advisor_id: "ADV-2026-001",
    role: "advisor",
    token_version: 0,
  });

  // 1. User cannot access admin chat reports
  const userAdminAttempt = await fetch(`${baseUrl}/api/chat-reports/admin`, {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  assert.equal(userAdminAttempt.status, 403);

  // 2. Advisor cannot access admin chat reports
  const advisorAdminAttempt = await fetch(`${baseUrl}/api/chat-reports/admin`, {
    headers: { Authorization: `Bearer ${advisorToken}` },
  });
  assert.equal(advisorAdminAttempt.status, 403);

  // 3. Unauthenticated caller is rejected
  const unauthAttempt = await fetch(`${baseUrl}/api/chat-reports/admin`);
  assert.equal(unauthAttempt.status, 401);

  // 4. Outsider user cannot report a conversation they are not part of
  const outsiderReport = await fetch(`${baseUrl}/api/chat-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${outsiderToken}`,
    },
    body: JSON.stringify({
      conversation_id: "CONV-TEST-001",
      report_category: "Harassment",
      report_description: "Attempting to report outside my conversation.",
    }),
  });
  assert.equal(outsiderReport.status, 403);

  // 5. Duplicate active report on same conversation is rejected
  const firstReport = await fetch(`${baseUrl}/api/chat-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      conversation_id: "CONV-TEST-001",
      report_category: "Misconduct",
      report_description: "First valid report against advisor.",
    }),
  });
  assert.equal(firstReport.status, 201);

  const duplicateReport = await fetch(`${baseUrl}/api/chat-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      conversation_id: "CONV-TEST-001",
      report_category: "Misconduct",
      report_description: "Duplicate report on same active conversation.",
    }),
  });
  assert.equal(duplicateReport.status, 409);
});

test("Test 5: Admin-advisor Socket.IO handler saves one encrypted message and delivers decrypted text", async () => {
  const adminConvo: Record<string, any> = {
    conversation_id: "AAC-TEST-1",
    admin_id: "ADMIN-2026-001",
    advisor_id: "ADV-2026-001",
    deletedForAdmin: false,
    deletedForAdvisor: false,
    messages: [],
    save: async () => undefined,
  };
  const origAdminConvoFindOne = (AdminAdvisorConversation as any).findOne;
  (AdminAdvisorConversation as any).findOne = async (filter: Record<string, any>) => {
    if (filter.conversation_id !== adminConvo.conversation_id) return null;
    if (filter.admin_id && filter.admin_id !== adminConvo.admin_id) return null;
    if (filter.advisor_id && filter.advisor_id !== adminConvo.advisor_id) return null;
    return adminConvo;
  };

  try {
    const handlers: Record<string, (...args: any[]) => any> = {};
    const sent: Array<{ event: string; data: any }> = [];
    const rooms = new Set<string>();
    const fakeSocket: any = {
      handshake: {
        auth: {
          role: "admin",
          token: signToken({
            admin_id: "ADMIN-2026-001",
            role: "admin",
            token_version: 0,
          }),
        },
        headers: { origin: "http://localhost:5173" },
      },
      data: {},
      rooms,
      on(event: string, fn: (...args: any[]) => any) {
        handlers[event] = fn;
        return this;
      },
      emit(event: string, data: any) {
        sent.push({ event, data });
        return true;
      },
      async join(room: string) {
        rooms.add(room);
      },
      async leave(room: string) {
        rooms.delete(room);
      },
      disconnect() {
        return this;
      },
    };

    let mw: any;
    let onConn: any;
    registerSocketHandlers({
      use(fn: any) {
        mw = fn;
      },
      on(event: string, fn: any) {
        if (event === "connection") onConn = fn;
      },
    } as any);

    await new Promise<void>((resolve, reject) =>
      mw(fakeSocket, (err?: Error) => (err ? reject(err) : resolve())),
    );
    onConn(fakeSocket);

    await handlers.join_conversation("AAC-TEST-1");
    await handlers.send_message({
      conversation_id: "AAC-TEST-1",
      sender: "admin",
      text: "Confidential admin check-in",
    });

    assert.equal(adminConvo.messages.length, 1);
    assert.ok(adminConvo.messages[0].text.startsWith("enc:"));
    const newMsgEvent = sent.find((e) => e.event === "new_message");
    assert.ok(newMsgEvent);
    assert.equal(newMsgEvent.data.message.text, "Confidential admin check-in");
  } finally {
    (AdminAdvisorConversation as any).findOne = origAdminConvoFindOne;
  }
});

test("Test 6: Advisor blocks & reports user -> appears in Admin blocked list, stops user messages, admin can unblock", async () => {
  const advisorToken = signToken({
    sub: "ADV-2026-001",
    id: "ADV-2026-001",
    advisor_id: "ADV-2026-001",
    role: "advisor",
    token_version: 0,
  });
  const userToken = signToken({
    sub: "SL-2026-USER1",
    id: "SL-2026-USER1",
    safelink_id: "SL-2026-USER1",
    role: "survivor",
    token_version: 0,
  });
  const adminToken = signToken({
    sub: "ADMIN-2026-001",
    id: "ADMIN-2026-001",
    admin_id: "ADMIN-2026-001",
    role: "admin",
    token_version: 0,
  });

  const blockRes = await fetch(`${baseUrl}/api/chat-reports`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${advisorToken}`,
    },
    body: JSON.stringify({
      conversation_id: "CONV-TEST-001",
      report_category: "Abusive language",
      report_description: "User continued sending abusive messages after warnings.",
      block_user: true,
    }),
  });
  assert.equal(blockRes.status, 201);
  const blockData = (await blockRes.json()) as any;
  assert.equal(blockData.report.blocked_by_advisor, true);
  assert.equal(conversationStore.get("CONV-TEST-001").blocked_by_advisor, true);

  // Blocked user cannot send new messages to that conversation
  const msgAttempt = await fetch(
    `${baseUrl}/api/conversations/CONV-TEST-001/message`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ text: "Trying to bypass block" }),
    },
  );
  assert.equal(msgAttempt.status, 403);

  // Appears in Admin Chat Reports with blocked filter
  const adminBlockedRes = await fetch(
    `${baseUrl}/api/chat-reports/admin?blocked=true`,
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  assert.equal(adminBlockedRes.status, 200);
  const adminBlocked = (await adminBlockedRes.json()) as any;
  assert.equal(adminBlocked.summary.blocked, 1);
  assert.equal(adminBlocked.reports.length, 1);
  assert.equal(adminBlocked.reports[0].blocked_by_advisor, true);

  // Admin unblocks user
  const unblockRes = await fetch(
    `${baseUrl}/api/chat-reports/admin/${blockData.report.report_id}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status: "resolved",
        administrative_action: "user_unblocked",
        admin_notes: "Reviewed and unblocked after clarification.",
      }),
    },
  );
  assert.equal(unblockRes.status, 200);
  const unblocked = (await unblockRes.json()) as any;
  assert.equal(unblocked.report.blocked_by_advisor, false);
  assert.equal(conversationStore.get("CONV-TEST-001").blocked_by_advisor, false);
});
