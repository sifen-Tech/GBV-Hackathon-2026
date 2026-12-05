import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import jwt from "jsonwebtoken";
import app from "../src/app";
import { Admin } from "../src/models/Admin";
import Advisor from "../src/models/Advisor";
import Conversation from "../src/models/Conversation";
import { SavedInformation } from "../src/models/SavedInformation";
import { Session } from "../src/models/Session";
import { SharedInformationLog } from "../src/models/SharedInformationLog";
import { encryptString } from "../src/services/crypto/encryptionService";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-saved-info-secret";
process.env.CONVERSATION_ENCRYPTION_KEY =
  process.env.CONVERSATION_ENCRYPTION_KEY || "0123456789abcdef".repeat(4);
process.env.FRONTEND_ORIGINS =
  "https://app.safelink.test,http://localhost:5173";

const secret = process.env.JWT_SECRET!;

const sessionStore = new Map<string, any>();
const advisorStore = new Map<string, any>();
const adminStore = new Map<string, any>();
const conversationStore = new Map<string, any>();
const savedInfoStore = new Map<string, any>();
const sharedLogStore = new Map<string, any>();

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

function matchesFilter(
  doc: Record<string, any>,
  filter: Record<string, any> = {},
): boolean {
  for (const [k, v] of Object.entries(filter)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if ("$ne" in v) {
        if (doc[k] === v.$ne) return false;
        continue;
      }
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

  (Admin as any).findOne = (filter: { admin_id?: string }) =>
    makeQuery(filter.admin_id ? adminStore.get(filter.admin_id) ?? null : null);

  (Conversation as any).findOne = (filter: Record<string, any> = {}) => {
    const found =
      Array.from(conversationStore.values()).find((doc) =>
        matchesFilter(doc, filter),
      ) ?? null;
    return makeQuery(found);
  };

  (Conversation as any).find = (filter: Record<string, any> = {}) => {
    const rows = Array.from(conversationStore.values()).filter((doc) =>
      matchesFilter(doc, filter),
    );
    return makeQuery(rows);
  };

  (SavedInformation as any).create = async (data: Record<string, any>) => {
    const now = new Date();
    const record: Record<string, any> = {
      ...data,
      _id: `si-${savedInfoStore.size + 1}`,
      created_at: now,
      updated_at: now,
      toObject() {
        return { ...this };
      },
      async save() {
        this.updated_at = new Date();
        savedInfoStore.set(this.saved_info_id, this);
        return this;
      },
    };
    savedInfoStore.set(record.saved_info_id, record);
    return record;
  };

  (SavedInformation as any).find = (filter: Record<string, any> = {}) => {
    const rows = Array.from(savedInfoStore.values())
      .filter((doc) => matchesFilter(doc, filter))
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    return makeQuery(rows);
  };

  (SavedInformation as any).findOne = (filter: Record<string, any> = {}) => {
    const found =
      Array.from(savedInfoStore.values()).find((doc) =>
        matchesFilter(doc, filter),
      ) ?? null;
    return makeQuery(found);
  };

  (SavedInformation as any).findOneAndDelete = async (
    filter: Record<string, any> = {},
  ) => {
    const found = Array.from(savedInfoStore.values()).find((doc) =>
      matchesFilter(doc, filter),
    );
    if (!found) return null;
    savedInfoStore.delete(found.saved_info_id);
    return found;
  };

  (SharedInformationLog as any).create = async (data: Record<string, any>) => {
    const record: Record<string, any> = {
      ...data,
      _id: `sh-${sharedLogStore.size + 1}`,
      shared_at: data.shared_at || new Date(),
    };
    sharedLogStore.set(record.share_id, record);
    return record;
  };

  (SharedInformationLog as any).find = (filter: Record<string, any> = {}) => {
    const rows = Array.from(sharedLogStore.values())
      .filter((doc) => matchesFilter(doc, filter))
      .sort(
        (a, b) =>
          new Date(b.shared_at).getTime() - new Date(a.shared_at).getTime(),
      );
    return makeQuery(rows);
  };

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
  savedInfoStore.clear();
  sharedLogStore.clear();

  sessionStore.set("SL-USER-1", {
    safelink_id: "SL-USER-1",
    token_version: 0,
  });
  sessionStore.set("SL-USER-2", {
    safelink_id: "SL-USER-2",
    token_version: 0,
  });

  advisorStore.set("ADV-MED-1", {
    advisor_id: "ADV-MED-1",
    name: "Dr. Med",
    type: "medical",
    active: true,
    token_version: 0,
  });
  advisorStore.set("ADV-LEGAL-1", {
    advisor_id: "ADV-LEGAL-1",
    name: "Counsel Legal",
    type: "legal",
    active: true,
    token_version: 0,
  });
  advisorStore.set("ADV-PSYCH-1", {
    advisor_id: "ADV-PSYCH-1",
    name: "Dr. Psych",
    type: "psychological",
    active: true,
    token_version: 0,
  });
  adminStore.set("ADMIN-1", {
    admin_id: "ADMIN-1",
    token_version: 0,
  });

  const medConvoId = "CONV-MED-1";
  conversationStore.set(medConvoId, {
    conversation_id: medConvoId,
    session_id: "SL-USER-1",
    advisor_id: "ADV-MED-1",
    advisor_type: "medical",
    hidden_for_user: false,
    hidden_for_advisor: false,
    blocked_by_advisor: false,
    urgent: false,
    created_at: new Date(),
    shared_advisor_contexts: [],
    save: async function () {
      conversationStore.set(medConvoId, this);
    },
    messages: [
      {
        message_id: "MSG-MED-INJURY",
        sender: "user",
        type: "text",
        text: encryptString(
          "Yesterday night I was assaulted at home and have bruises and severe arm pain.",
          medConvoId,
        ),
        timestamp: new Date(),
        edited: false,
        deleted: false,
        deleted_for_user: false,
        deleted_for_advisor: false,
        deleted_for_everyone: false,
      },
      {
        message_id: "MSG-MED-PRIVATE",
        sender: "user",
        type: "text",
        text: encryptString(
          "Unrelated private medical detail about my chronic insomnia medication.",
          medConvoId,
        ),
        timestamp: new Date(),
        edited: false,
        deleted: false,
        deleted_for_user: false,
        deleted_for_advisor: false,
        deleted_for_everyone: false,
      },
      {
        message_id: "MSG-MED-AUDIO",
        sender: "user",
        type: "audio",
        text: "",
        exclude_from_shared_context: true,
        timestamp: new Date(),
        deleted: false,
      },
    ],
  });

  const legalConvoId = "CONV-LEGAL-1";
  conversationStore.set(legalConvoId, {
    conversation_id: legalConvoId,
    session_id: "SL-USER-1",
    advisor_id: "ADV-LEGAL-1",
    advisor_type: "legal",
    hidden_for_user: false,
    hidden_for_advisor: false,
    blocked_by_advisor: false,
    urgent: false,
    created_at: new Date(),
    shared_advisor_contexts: [],
    save: async function () {
      conversationStore.set(legalConvoId, this);
    },
    messages: [
      {
        message_id: "MSG-LEGAL-GREET",
        sender: "advisor",
        type: "text",
        text: encryptString("Hello, how can I help you legally today?", legalConvoId),
        timestamp: new Date(),
        edited: false,
        deleted: false,
        deleted_for_user: false,
        deleted_for_advisor: false,
        deleted_for_everyone: false,
      },
    ],
  });

  const psychConvoId = "CONV-PSYCH-1";
  conversationStore.set(psychConvoId, {
    conversation_id: psychConvoId,
    session_id: "SL-USER-1",
    advisor_id: "ADV-PSYCH-1",
    advisor_type: "psychological",
    hidden_for_user: false,
    hidden_for_advisor: false,
    blocked_by_advisor: false,
    urgent: false,
    created_at: new Date(),
    shared_advisor_contexts: [],
    save: async function () {
      conversationStore.set(psychConvoId, this);
    },
    messages: [],
  });
});

test("End-to-end saved info: save, suggest, edit, delete, consent-share to legal, and keep unrelated private data isolated", async () => {
  const userToken = signToken({
    sub: "SL-USER-1",
    id: "SL-USER-1",
    safelink_id: "SL-USER-1",
    role: "survivor",
    token_version: 0,
  });
  const legalAdvisorToken = signToken({
    sub: "ADV-LEGAL-1",
    id: "ADV-LEGAL-1",
    advisor_id: "ADV-LEGAL-1",
    role: "advisor",
    token_version: 0,
  });

  // 1. Smart suggestions find incident/injury message, never auto-save or auto-share
  const suggestRes = await fetch(
    `${baseUrl}/api/saved-info/suggestions?target_advisor_type=legal`,
    { headers: { Authorization: `Bearer ${userToken}` } },
  );
  assert.equal(suggestRes.status, 200);
  const suggestData = (await suggestRes.json()) as any;
  assert.ok(suggestData.suggestions.length >= 1);
  assert.equal(suggestData.suggestions[0].message_id, "MSG-MED-INJURY");
  assert.equal(savedInfoStore.size, 0);
  assert.equal(sharedLogStore.size, 0);

  // 2. Voice notes cannot be saved for sharing
  const audioSaveRes = await fetch(`${baseUrl}/api/saved-info`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      source_conversation_id: "CONV-MED-1",
      original_message_id: "MSG-MED-AUDIO",
      saved_content: "Voice note",
    }),
  });
  assert.equal(audioSaveRes.status, 400);

  // 3. Save injury/incident message and another item (which user will choose NOT to share)
  const save1Res = await fetch(`${baseUrl}/api/saved-info`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      source_conversation_id: "CONV-MED-1",
      original_message_id: "MSG-MED-INJURY",
      saved_content:
        "Yesterday night I was assaulted at home and have bruises and severe arm pain.",
    }),
  });
  assert.equal(save1Res.status, 201);
  const save1 = (await save1Res.json()) as any;
  const savedId1 = save1.item.saved_info_id;
  // Stored encrypted in DB
  assert.ok(savedInfoStore.get(savedId1).saved_content.startsWith("enc:"));

  const save2Res = await fetch(`${baseUrl}/api/saved-info`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      source_conversation_id: "CONV-MED-1",
      original_message_id: "MSG-MED-PRIVATE",
      saved_content: "Unrelated private medical detail about insomnia.",
    }),
  });
  assert.equal(save2Res.status, 201);
  const save2 = (await save2Res.json()) as any;
  const savedId2 = save2.item.saved_info_id;

  // 4. Edit saved item 1 before sharing, and delete a temporary note
  const editRes = await fetch(`${baseUrl}/api/saved-info/${savedId1}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      saved_content:
        "Incident occurred yesterday night at home resulting in arm injury and bruising.",
    }),
  });
  assert.equal(editRes.status, 200);
  const edited = (await editRes.json()) as any;
  assert.equal(
    edited.item.saved_content,
    "Incident occurred yesterday night at home resulting in arm injury and bruising.",
  );

  // Create and delete a third item
  const tempRes = await fetch(`${baseUrl}/api/saved-info`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      source_conversation_id: "CONV-MED-1",
      saved_content: "Temporary note to remove",
    }),
  });
  const tempData = (await tempRes.json()) as any;
  const delRes = await fetch(
    `${baseUrl}/api/saved-info/${tempData.item.saved_info_id}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${userToken}` },
    },
  );
  assert.equal(delRes.status, 200);
  assert.equal(savedInfoStore.size, 2);

  // 5. Sharing without explicit consent is rejected
  const noConsentRes = await fetch(`${baseUrl}/api/saved-info/share`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      recipient_conversation_id: "CONV-LEGAL-1",
      selected_information_ids: [savedId1],
      user_consent: false,
    }),
  });
  assert.equal(noConsentRes.status, 400);

  // 6. Share ONLY savedId1 (NOT savedId2!) with Legal Advisor after explicit confirmation
  const shareRes = await fetch(`${baseUrl}/api/saved-info/share`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${userToken}`,
    },
    body: JSON.stringify({
      recipient_conversation_id: "CONV-LEGAL-1",
      selected_information_ids: [savedId1],
      user_consent: true,
    }),
  });
  assert.equal(shareRes.status, 201);
  const shareData = (await shareRes.json()) as any;
  assert.equal(shareData.shared_log.user_consent, true);
  assert.equal(shareData.shared_log.recipient_advisor_type, "legal");
  assert.deepEqual(shareData.shared_log.selected_information_ids, [savedId1]);
  assert.ok(
    shareData.shared_log.shared_content.includes(
      "Shared Information from Previous Advisor",
    ),
  );
  assert.ok(
    shareData.shared_log.shared_content.includes(
      "Incident occurred yesterday night at home resulting in arm injury and bruising.",
    ),
  );
  assert.ok(!shareData.shared_log.shared_content.includes("insomnia"));

  // 7. Legal advisor reads their conversation and sees ONLY the shared context, NOT CONV-MED-1
  const legalReadOwn = await fetch(
    `${baseUrl}/api/advisor/conversation/CONV-LEGAL-1`,
    { headers: { Authorization: `Bearer ${legalAdvisorToken}` } },
  );
  assert.equal(legalReadOwn.status, 200);
  const legalConvo = (await legalReadOwn.json()) as any;
  assert.equal(legalConvo.shared_advisor_contexts.length, 1);
  assert.ok(
    legalConvo.messages.some((m: any) =>
      m.text.includes("Shared Information from Previous Advisor"),
    ),
  );
  assert.ok(
    !JSON.stringify(legalConvo).includes("insomnia") &&
      !JSON.stringify(legalConvo).includes(savedId2),
  );

  // Psychological conversation where user chose NOT to share remains completely empty
  assert.equal(conversationStore.get("CONV-PSYCH-1").messages.length, 0);
  assert.equal(
    conversationStore.get("CONV-PSYCH-1").shared_advisor_contexts.length,
    0,
  );
});

test("Security: unauthorized advisors, admins, and other users cannot access saved info or cross-advisor conversations", async () => {
  const user1Token = signToken({
    sub: "SL-USER-1",
    id: "SL-USER-1",
    safelink_id: "SL-USER-1",
    role: "survivor",
    token_version: 0,
  });
  const user2Token = signToken({
    sub: "SL-USER-2",
    id: "SL-USER-2",
    safelink_id: "SL-USER-2",
    role: "survivor",
    token_version: 0,
  });
  const legalAdvisorToken = signToken({
    sub: "ADV-LEGAL-1",
    id: "ADV-LEGAL-1",
    advisor_id: "ADV-LEGAL-1",
    role: "advisor",
    token_version: 0,
  });
  const adminToken = signToken({
    sub: "ADMIN-1",
    id: "ADMIN-1",
    admin_id: "ADMIN-1",
    role: "admin",
    token_version: 0,
  });

  // Save an item as user 1
  const saveRes = await fetch(`${baseUrl}/api/saved-info`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${user1Token}`,
    },
    body: JSON.stringify({
      source_conversation_id: "CONV-MED-1",
      saved_content: "Private saved detail for user 1",
    }),
  });
  const savedItem = ((await saveRes.json()) as any).item;

  // Advisor cannot access /api/saved-info or /api/saved-info/suggestions
  const advSavedRes = await fetch(`${baseUrl}/api/saved-info`, {
    headers: { Authorization: `Bearer ${legalAdvisorToken}` },
  });
  assert.equal(advSavedRes.status, 403);

  const advSuggestRes = await fetch(`${baseUrl}/api/saved-info/suggestions`, {
    headers: { Authorization: `Bearer ${legalAdvisorToken}` },
  });
  assert.equal(advSuggestRes.status, 403);

  // Legal advisor cannot access user's medical conversation directly
  const advReadMedRes = await fetch(
    `${baseUrl}/api/advisor/conversation/CONV-MED-1`,
    { headers: { Authorization: `Bearer ${legalAdvisorToken}` } },
  );
  assert.equal(advReadMedRes.status, 404);

  // Admin cannot access user's saved info
  const adminSavedRes = await fetch(`${baseUrl}/api/saved-info`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminSavedRes.status, 403);

  // Another user cannot view, edit, delete, or save from user 1's conversation
  const user2List = await fetch(`${baseUrl}/api/saved-info`, {
    headers: { Authorization: `Bearer ${user2Token}` },
  });
  assert.equal(user2List.status, 200);
  assert.equal(((await user2List.json()) as any).items.length, 0);

  const user2Edit = await fetch(
    `${baseUrl}/api/saved-info/${savedItem.saved_info_id}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user2Token}`,
      },
      body: JSON.stringify({ saved_content: "Tampered" }),
    },
  );
  assert.equal(user2Edit.status, 404);

  const user2SaveFromUser1Convo = await fetch(`${baseUrl}/api/saved-info`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${user2Token}`,
    },
    body: JSON.stringify({
      source_conversation_id: "CONV-MED-1",
      saved_content: "Stealing",
    }),
  });
  assert.equal(user2SaveFromUser1Convo.status, 404);
});
