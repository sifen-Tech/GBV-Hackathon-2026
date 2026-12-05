import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_safepath";
process.env.CONVERSATION_ENCRYPTION_KEY =
  process.env.CONVERSATION_ENCRYPTION_KEY || "0123456789abcdef".repeat(4);

import app from "../app";
import Advisor from "../models/Advisor";
import { ConfidentialProfile } from "../models/ConfidentialProfile";
import Conversation from "../models/Conversation";
import RagChunk from "../models/RagChunk";
import RagConversation from "../models/RagConversation";
import RagDocument from "../models/RagDocument";
import { Session } from "../models/Session";
import {
  computeBlindIndex,
  decryptBuffer,
  decryptEnvelope,
  decryptString,
  encryptBuffer,
  encryptEnvelope,
  encryptString,
  isEncryptedString,
} from "../services/crypto/encryptionService";
import {
  decryptConfidentialProfileFields,
  encryptConfidentialDetails,
} from "../services/crypto/recordCryptoService";
import { generateEmbeddings } from "../services/rag/embeddingService";
import { generateGroundedRagResponse } from "../services/rag/llmSafetyService";
import { minimizePiiForExternalLlm } from "../services/rag/piiMinimizationService";

// ----------------------------------------------------------------------------
// 1. AES-256-GCM Encryption / Decryption, Nonce Uniqueness & Tamper Detection
// ----------------------------------------------------------------------------
test("AES-256-GCM encryption uses unique nonces, stores version/nonce, detects tampering, and rejects missing keys", () => {
  const plaintext = "Confidential survivor message: I need help safely.";
  const aad = "RAG-test-123";

  const env1 = encryptEnvelope(plaintext, aad);
  const env2 = encryptEnvelope(plaintext, aad);

  assert.equal(env1.v, "v1");
  assert.notEqual(env1.iv, env2.iv, "Each encryption must use a unique nonce");
  assert.notEqual(env1.ct, env2.ct, "Identical plaintexts must produce distinct ciphertexts");
  assert.equal(decryptEnvelope(env1, aad), plaintext);
  assert.equal(decryptEnvelope(env2, aad), plaintext);

  // Tamper auth tag / ciphertext -> must fail authentication
  const tamperedTag = {
    ...env1,
    tag: Buffer.alloc(16, 0xaa).toString("base64url"),
  };
  assert.throws(() => decryptEnvelope(tamperedTag, aad));

  // Wrong AAD -> must fail authentication
  assert.throws(() => decryptEnvelope(env1, "RAG-wrong-id"));

  // String envelope format
  const encStr = encryptString(plaintext, aad);
  assert.equal(isEncryptedString(encStr), true);
  assert.ok(!encStr.includes("Confidential survivor"));
  assert.equal(decryptString(encStr, { aad }), plaintext);

  // Binary buffer encryption (voice notes)
  const audioSample = Buffer.from("fake-webm-binary-audio-frame");
  const encBuf = encryptBuffer(audioSample, "CONV-audio-1");
  assert.ok(!encBuf.includes(audioSample));
  assert.deepEqual(decryptBuffer(encBuf, { aad: "CONV-audio-1" }), audioSample);
  assert.throws(() => decryptBuffer(encBuf, { aad: "CONV-other" }));

  // Confidential profile details encryption + blind index
  const detailsEnv = encryptConfidentialDetails(
    {
      age: 28,
      gender: "female",
      safe_contact_preferences: {
        preferred_method: "in_app_only",
        safe_to_call: false,
        safe_to_leave_message: false,
        do_not_contact: true,
      },
    },
    "SF-CONF-1",
  );
  const decryptedProfile = decryptConfidentialProfileFields({
    safelink_id: "SF-CONF-1",
    name: encryptString("Test Survivor", "SF-CONF-1"),
    email: encryptString("survivor@example.org", "SF-CONF-1"),
    phone: encryptString("+251911000111", "SF-CONF-1"),
    age: null,
    gender: "prefer_not_to_say",
    encrypted_details: detailsEnv,
  });
  assert.equal(decryptedProfile.name, "Test Survivor");
  assert.equal(decryptedProfile.email, "survivor@example.org");
  assert.equal(decryptedProfile.phone, "+251911000111");
  assert.equal(decryptedProfile.age, 28);
  assert.equal(decryptedProfile.gender, "female");
  assert.equal(decryptedProfile.safe_contact_preferences.do_not_contact, true);

  assert.equal(
    computeBlindIndex("Survivor@Example.org"),
    computeBlindIndex("survivor@example.org"),
  );

  // Missing key must fail cleanly
  const prevKey = process.env.CONVERSATION_ENCRYPTION_KEY;
  delete process.env.CONVERSATION_ENCRYPTION_KEY;
  try {
    assert.throws(() => encryptString("test"));
  } finally {
    process.env.CONVERSATION_ENCRYPTION_KEY = prevKey;
  }
});

// ----------------------------------------------------------------------------
// 2. PII Minimization before external Addis AI transmission
// ----------------------------------------------------------------------------
test("minimizePiiForExternalLlm strips direct identifiers while preserving clinical/legal context", () => {
  const raw =
    "My name is Selam Bekele, ID SF-123456, call +251 911 223 344 or email selam@example.com. I have physical injuries and need legal protection.";
  const minimized = minimizePiiForExternalLlm(raw);

  assert.ok(!minimized.includes("Selam Bekele"));
  assert.ok(!minimized.includes("SF-123456"));
  assert.ok(!minimized.includes("251 911 223 344"));
  assert.ok(!minimized.includes("selam@example.com"));
  assert.match(minimized, /physical injuries/i);
  assert.match(minimized, /legal protection/i);
});

// ----------------------------------------------------------------------------
// 3. Addis AI Integration, Context Grounding, Failure Fallback & No Gemini/OpenAI/Anthropic
// ----------------------------------------------------------------------------
test("Addis AI RAG integration passes ADDIS_API_KEY + retrieved context + minimized PII and falls back safely on failure", async (t) => {
  let capturedHeaders: Record<string, any> = {};
  let capturedBody: Record<string, any> = {};
  let nextStatus = 200;
  let nextPayload: any = {};

  const mockAddis = http.createServer((req, res) => {
    capturedHeaders = req.headers;
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        capturedBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        capturedBody = {};
      }
      res.writeHead(nextStatus, { "Content-Type": "application/json" });
      res.end(JSON.stringify(nextPayload));
    });
  });

  await new Promise<void>((resolve) =>
    mockAddis.listen(0, "127.0.0.1", resolve),
  );
  t.after(() => mockAddis.close());

  const addr = mockAddis.address() as { port: number };
  const prevUrl = process.env.ADDIS_API_URL;
  const prevKey = process.env.ADDIS_API_KEY;

  process.env.ADDIS_API_URL = `http://127.0.0.1:${addr.port}/api/v1/chat_generate`;
  process.env.ADDIS_API_KEY = "sk_test_addis_dummy_987654";

  t.after(() => {
    if (prevUrl) process.env.ADDIS_API_URL = prevUrl;
    else delete process.env.ADDIS_API_URL;
    if (prevKey) process.env.ADDIS_API_KEY = prevKey;
    else delete process.env.ADDIS_API_KEY;
  });

  const sampleChunks = [
    {
      chunkId: "chk_med_1",
      documentId: "doc_med_1",
      documentTitle: "Medical Support Guide",
      sectionTitle: "Emergency Care",
      topic: "medical",
      content: "Seek medical care within 72 hours for PEP and injury evaluation.",
      language: "en" as const,
      category: "medical" as const,
      chunkIndex: 0,
      score: 0.85,
      vectorScore: 0.85,
      lexicalScore: 0.8,
    },
  ];

  // 3a. Successful Addis AI grounded response
  nextStatus = 200;
  nextPayload = {
    response_text: JSON.stringify({
      answer:
        "I am sorry you are experiencing pain. Based on SafeLink guidance, please seek medical care within 72 hours for injury evaluation and PEP.",
      insufficient_documentation: false,
      immediate_danger: false,
      needs_clarification: false,
      clarifying_question: null,
      recommended_advisors: [
        {
          advisor_type: "medical",
          confidence: 0.92,
          reason: "Physical injury evaluation and timely medical care.",
        },
      ],
    }),
  };

  const okRes = await generateGroundedRagResponse({
    userMessage:
      "My name is Abebe Kebede and email abebe@test.org. I have physical injuries and pain.",
    preferredLanguage: "en",
    detectedLanguage: "en",
    historyMessages: [],
    retrievedChunks: sampleChunks,
  });

  assert.equal(okRes.provider, "addis_ai");
  assert.equal(capturedHeaders["x-api-key"], "sk_test_addis_dummy_987654");
  assert.equal(capturedBody.target_language, "en");
  assert.match(capturedBody.prompt, /Medical Support Guide/);
  assert.match(capturedBody.prompt, /PEP and injury evaluation/);
  assert.ok(!capturedBody.prompt.includes("Abebe Kebede"));
  assert.ok(!capturedBody.prompt.includes("abebe@test.org"));
  assert.equal(okRes.llmRecommendations[0]?.advisor_type, "medical");

  // 3b. Addis AI failure -> falls back ONLY to safe grounded_fallback (never Gemini/OpenAI/Anthropic)
  nextStatus = 500;
  nextPayload = { error: "Upstream unavailable" };

  const fallbackRes = await generateGroundedRagResponse({
    userMessage: "I have physical injuries and pain.",
    preferredLanguage: "en",
    detectedLanguage: "en",
    historyMessages: [],
    retrievedChunks: sampleChunks,
  });

  assert.equal(fallbackRes.provider, "grounded_fallback");
  assert.equal(fallbackRes.insufficientDocumentation, false);
  assert.match(fallbackRes.answer, /SafeLink/i);

  // 3c. Verify ADDIS_API_KEY and Gemini/OpenAI/Anthropic are not used in frontend or llmSafetyService
  const llmSource = fs.readFileSync(
    path.resolve(__dirname, "../../src/services/rag/llmSafetyService.ts"),
    "utf8",
  );
  assert.ok(!llmSource.includes("@google/generative-ai"));
  assert.ok(!llmSource.includes("GEMINI_API_KEY"));
  assert.ok(!llmSource.includes("OPENAI_API_KEY"));
  assert.ok(!llmSource.includes("ANTHROPIC_API_KEY"));
});

// ----------------------------------------------------------------------------
// 4. End-to-End Authorization, Encrypted Storage, Message & Conversation Deletion
// ----------------------------------------------------------------------------
test("HTTP API enforces strict JWT auth, stores encrypted records, deletes individual messages & entire conversations + derived records", async (t) => {
  const docsStore: any[] = [];
  const chunksStore: any[] = [];
  const ragConvosStore: any[] = [];
  const advisorConvosStore: any[] = [];
  const profilesStore: any[] = [];

  const origSessionExists = Session.exists;
  const origSessionFindOne = Session.findOne;
  const origAdvisorFind = Advisor.find;
  const origAdvisorFindOne = Advisor.findOne;
  const origRagDocFind = RagDocument.find;
  const origRagChunkFind = RagChunk.find;
  const origRagConvoFind = RagConversation.find;
  const origRagConvoFindOne = RagConversation.findOne;
  const origRagConvoCreate = RagConversation.create;
  const origRagConvoDeleteOne = RagConversation.deleteOne;
  const origRagConvoUpdateMany = RagConversation.updateMany;
  const origConvoFind = Conversation.find;
  const origConvoFindOne = Conversation.findOne;
  const origConvoCreate = Conversation.create;
  const origConvoDeleteOne = Conversation.deleteOne;
  const origConvoUpdateMany = Conversation.updateMany;
  const origConvoAggregate = Conversation.aggregate;
  const origProfileFindOne = ConfidentialProfile.findOne;

  t.after(() => {
    Session.exists = origSessionExists;
    Session.findOne = origSessionFindOne;
    Advisor.find = origAdvisorFind;
    Advisor.findOne = origAdvisorFindOne;
    RagDocument.find = origRagDocFind;
    RagChunk.find = origRagChunkFind;
    RagConversation.find = origRagConvoFind;
    RagConversation.findOne = origRagConvoFindOne;
    RagConversation.create = origRagConvoCreate;
    RagConversation.deleteOne = origRagConvoDeleteOne;
    RagConversation.updateMany = origRagConvoUpdateMany;
    Conversation.find = origConvoFind;
    Conversation.findOne = origConvoFindOne;
    Conversation.create = origConvoCreate;
    Conversation.deleteOne = origConvoDeleteOne;
    Conversation.updateMany = origConvoUpdateMany;
    Conversation.aggregate = origConvoAggregate;
    ConfidentialProfile.findOne = origProfileFindOne;
  });

  // Two distinct test survivor accounts + 1 test advisor
  const validSessions = new Set(["SF-USER-A", "SF-USER-B"]);
  (Session as any).exists = async (q: any) =>
    validSessions.has(q?.safelink_id) ? { _id: q.safelink_id } : null;
  (Session as any).findOne = (q: any) => ({
    select: () => ({
      lean: async () =>
        validSessions.has(q?.safelink_id)
          ? { safelink_id: q.safelink_id, language: "en", token_version: 0 }
          : null,
    }),
  });

  const testAdvisors = [
    {
      advisor_id: "ADV-MED-TEST",
      type: "medical",
      name: "Dr. Test",
      active: true,
      token_version: 0,
      working_hours: { start: "00:00", end: "23:59" },
    },
  ];
  (Advisor as any).find = () => {
    const chain: any = {
      select: () => chain,
      lean: async () => testAdvisors,
      then: (res: any, rej: any) => Promise.resolve(testAdvisors).then(res, rej),
    };
    return chain;
  };
  (Advisor as any).findOne = (q: any) => {
    const found =
      testAdvisors.find(
        (a) =>
          (!q?.advisor_id || a.advisor_id === q.advisor_id) &&
          (!q?.type || a.type === q.type) &&
          a.active,
      ) ?? null;
    const chain: any = {
      select: () => chain,
      lean: async () => found,
      then: (res: any, rej: any) => Promise.resolve(found).then(res, rej),
    };
    return chain;
  };

  // Seed 1 active medical RAG doc
  const medText =
    "Medical Support: Survivors experiencing physical injuries or pain should see a Medical Advisor for clinical care.";
  const [medVec] = (await generateEmbeddings([medText], "document")).embeddings;
  docsStore.push({
    _id: "doc_med_sec",
    title: "Medical Care Guide",
    category: "medical",
    language: "en",
    status: "ready",
    approved: true,
    active: true,
  });
  chunksStore.push({
    _id: "chk_med_sec",
    documentId: "doc_med_sec",
    documentTitle: "Medical Care Guide",
    content: medText,
    normalizedContent: medText.toLowerCase(),
    language: "en",
    category: "medical",
    approved: true,
    active: true,
    chunkIndex: 0,
    embedding: medVec,
    embeddingModel: "local-multilingual-v1",
  });

  (RagDocument as any).find = () => {
    const chain: any = {
      select: () => chain,
      lean: async () => docsStore,
    };
    return chain;
  };
  (RagChunk as any).find = () => {
    const chain: any = {
      select: () => chain,
      lean: async () => chunksStore,
    };
    return chain;
  };

  (RagConversation as any).find = (q: any) => {
    const filtered = ragConvosStore.filter(
      (c) =>
        (!q?.session_id || c.session_id === q.session_id) &&
        !(q?.deleted_for_user?.$ne === true && c.deleted_for_user === true),
    );
    const chain: any = {
      sort: () => chain,
      lean: async () => filtered,
      then: (res: any, rej: any) => Promise.resolve(filtered).then(res, rej),
    };
    return chain;
  };
  (RagConversation as any).findOne = (q: any) => {
    const found =
      ragConvosStore.find(
        (c) =>
          (!q?.rag_conversation_id ||
            c.rag_conversation_id === q.rag_conversation_id) &&
          (!q?.session_id || c.session_id === q.session_id) &&
          !(q?.deleted_for_user?.$ne === true && c.deleted_for_user === true),
      ) ?? null;
    const chain: any = {
      sort: () => chain,
      select: () => chain,
      lean: async () => found,
      then: (res: any, rej: any) => Promise.resolve(found).then(res, rej),
    };
    return chain;
  };
  (RagConversation as any).create = async (payload: any) => {
    const rec: any = {
      ...payload,
      createdAt: new Date(),
      updatedAt: new Date(),
      save: async () => {
        rec.updatedAt = new Date();
        return rec;
      },
    };
    ragConvosStore.push(rec);
    return rec;
  };
  (RagConversation as any).deleteOne = async (q: any) => {
    const idx = ragConvosStore.findIndex(
      (c) =>
        c.rag_conversation_id === q?.rag_conversation_id &&
        c.session_id === q?.session_id,
    );
    if (idx >= 0) ragConvosStore.splice(idx, 1);
    return { deletedCount: idx >= 0 ? 1 : 0 };
  };
  (RagConversation as any).updateMany = async (q: any, update: any) => {
    for (const c of ragConvosStore) {
      if (
        (!q?.rag_conversation_id ||
          c.rag_conversation_id === q.rag_conversation_id) &&
        (!q?.session_id || c.session_id === q.session_id) &&
        update?.$pull?.handoffs?.conversation_id
      ) {
        c.handoffs = c.handoffs.filter(
          (h: any) =>
            h.conversation_id !== update.$pull.handoffs.conversation_id,
        );
      }
    }
    return { modifiedCount: 1 };
  };

  (Conversation as any).aggregate = async () => [];
  (Conversation as any).find = (q: any) => {
    const filtered = advisorConvosStore.filter(
      (c) =>
        (!q?.session_id || c.session_id === q.session_id) &&
        !(q?.hidden_for_user === false && c.hidden_for_user === true),
    );
    const chain: any = {
      sort: () => chain,
      lean: async () => filtered,
      then: (res: any, rej: any) => Promise.resolve(filtered).then(res, rej),
    };
    return chain;
  };
  (Conversation as any).findOne = (q: any) => {
    const found =
      advisorConvosStore.find(
        (c) =>
          (!q?.conversation_id || c.conversation_id === q.conversation_id) &&
          (!q?.session_id || c.session_id === q.session_id),
      ) ?? null;
    const chain: any = {
      sort: () => chain,
      select: () => chain,
      lean: async () => found,
      then: (res: any, rej: any) => Promise.resolve(found).then(res, rej),
    };
    return chain;
  };
  (Conversation as any).create = async (payload: any) => {
    const rec: any = {
      ...payload,
      hidden_for_user: payload.hidden_for_user ?? false,
      hidden_for_advisor: payload.hidden_for_advisor ?? false,
      created_at: new Date(),
      save: async () => rec,
    };
    advisorConvosStore.push(rec);
    return rec;
  };
  (Conversation as any).deleteOne = async (q: any) => {
    const idx = advisorConvosStore.findIndex(
      (c) =>
        c.conversation_id === q?.conversation_id &&
        c.session_id === q?.session_id,
    );
    if (idx >= 0) advisorConvosStore.splice(idx, 1);
    return { deletedCount: idx >= 0 ? 1 : 0 };
  };
  (Conversation as any).updateMany = async (q: any, update: any) => {
    for (const c of advisorConvosStore) {
      if (
        c.session_id === q?.session_id &&
        c.rag_handoff?.rag_conversation_id ===
          q?.["rag_handoff.rag_conversation_id"] &&
        update?.$set?.["rag_handoff.shared_summary"] !== undefined
      ) {
        c.rag_handoff.shared_summary = update.$set["rag_handoff.shared_summary"];
      }
    }
    return { modifiedCount: 1 };
  };
  (ConfidentialProfile as any).findOne = (q: any) => {
    const found = profilesStore.find((p) => p.safelink_id === q?.safelink_id) ?? null;
    const chain: any = {
      lean: async () => found,
    };
    return chain;
  };

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const tokenA = jwt.sign(
    { sub: "SF-USER-A", id: "SF-USER-A", role: "survivor", token_version: 0 },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );
  const tokenB = jwt.sign(
    { sub: "SF-USER-B", id: "SF-USER-B", role: "survivor", token_version: 0 },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );

  // 4a. Reject unauthenticated / spoofed x-session-id access
  const spoofRagRes = await fetch(`${baseUrl}/api/rag/conversations`, {
    headers: { "x-session-id": "SF-USER-A" },
  });
  assert.equal(spoofRagRes.status, 401);

  const spoofConvoRes = await fetch(
    `${baseUrl}/api/conversations/session/SF-USER-A/all`,
    { headers: { "x-session-id": "SF-USER-A" } },
  );
  assert.equal(spoofConvoRes.status, 401);

  // 4b. User A sends a RAG message -> API returns decrypted text, DB stores AES-256-GCM ciphertext
  const secretUserText = "I have injuries and severe pain after an attack.";
  const chatRes = await fetch(`${baseUrl}/api/rag/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${tokenA}`,
    },
    body: JSON.stringify({
      preferred_language: "en",
      message: secretUserText,
    }),
  });
  assert.equal(chatRes.status, 200);
  const chatJson = (await chatRes.json()) as any;
  const ragId = chatJson.rag_conversation_id;
  const userMsgId = chatJson.user_message.message_id;
  const assistantMsgId = chatJson.assistant_message.message_id;

  assert.equal(chatJson.user_message.text, secretUserText);

  // Inspect raw DB record -> must NOT contain plaintext!
  const storedRag = ragConvosStore.find((c) => c.rag_conversation_id === ragId);
  assert.ok(storedRag);
  assert.equal(isEncryptedString(storedRag.messages[0].text), true);
  assert.equal(isEncryptedString(storedRag.messages[1].text), true);
  assert.ok(!storedRag.messages[0].text.includes("severe pain"));
  assert.equal(
    decryptString(storedRag.messages[0].text, { aad: ragId }),
    secretUserText,
  );

  // Ensure API keys & encryption keys are never exposed in responses
  const serializedChat = JSON.stringify(chatJson);
  assert.ok(!serializedChat.includes(process.env.CONVERSATION_ENCRYPTION_KEY!));

  // 4c. Cross-user unauthorized access blocked
  const crossReadRag = await fetch(
    `${baseUrl}/api/rag/conversations/${ragId}`,
    { headers: { Authorization: `Bearer ${tokenB}` } },
  );
  assert.equal(crossReadRag.status, 404);

  const crossDeleteMsg = await fetch(
    `${baseUrl}/api/rag/conversations/${ragId}/messages/${userMsgId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenB}` },
    },
  );
  assert.equal(crossDeleteMsg.status, 404);

  // User A cannot delete assistant message via user-message delete
  const deleteAssistantAttempt = await fetch(
    `${baseUrl}/api/rag/conversations/${ragId}/messages/${assistantMsgId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    },
  );
  assert.equal(deleteAssistantAttempt.status, 403);

  // 4d. User A creates a handoff Advisor conversation with summary, then sends an advisor message
  const handoffSummary = "Sensitive summary about physical injuries.";
  const connectRes = await fetch(
    `${baseUrl}/api/rag/conversations/${ragId}/connect`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        advisor_type: "medical",
        consent_given: true,
        consent_scope: "summary",
        shared_summary: handoffSummary,
      }),
    },
  );
  assert.equal(connectRes.status, 201);
  const connectJson = (await connectRes.json()) as any;
  const advConvoId = connectJson.conversation.conversation_id;

  const storedAdvConvo = advisorConvosStore.find(
    (c) => c.conversation_id === advConvoId,
  );
  assert.ok(storedAdvConvo);
  assert.equal(isEncryptedString(storedAdvConvo.rag_handoff.shared_summary), true);
  assert.ok(!storedAdvConvo.rag_handoff.shared_summary.includes("Sensitive summary"));

  // User A sends an individual advisor message
  const sendAdvRes = await fetch(
    `${baseUrl}/api/conversations/${advConvoId}/message`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ text: "My private follow-up note" }),
    },
  );
  assert.equal(sendAdvRes.status, 200);
  const sendAdvJson = (await sendAdvRes.json()) as any;
  const advUserMsg = sendAdvJson.conversation.messages.find(
    (m: any) => m.text === "My private follow-up note",
  );
  assert.ok(advUserMsg);
  const advisorGreetingMsg = sendAdvJson.conversation.messages.find(
    (m: any) => m.sender === "advisor",
  );
  assert.ok(advisorGreetingMsg);

  // User B cannot access User A's advisor conversation
  const crossAdvGet = await fetch(
    `${baseUrl}/api/conversations/${advConvoId}`,
    { headers: { Authorization: `Bearer ${tokenB}` } },
  );
  assert.equal(crossAdvGet.status, 403);

  // User A cannot delete advisor's message
  const deleteAdvisorMsgAttempt = await fetch(
    `${baseUrl}/api/conversations/${advConvoId}/message/${advisorGreetingMsg.message_id}`,
    {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ deleteType: "everyone" }),
    },
  );
  assert.equal(deleteAdvisorMsgAttempt.status, 403);

  // 4e. Delete individual messages (RAG + Advisor) and verify removal from DB and API
  const delRagMsgRes = await fetch(
    `${baseUrl}/api/rag/conversations/${ragId}/messages/${userMsgId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    },
  );
  assert.equal(delRagMsgRes.status, 200);
  assert.equal(
    storedRag.messages.some((m: any) => m.message_id === userMsgId),
    false,
  );

  const delAdvMsgRes = await fetch(
    `${baseUrl}/api/conversations/${advConvoId}/message/${advUserMsg.message_id}`,
    {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ deleteType: "everyone" }),
    },
  );
  assert.equal(delAdvMsgRes.status, 200);
  assert.equal(
    storedAdvConvo.messages.some(
      (m: any) => m.message_id === advUserMsg.message_id,
    ),
    false,
  );

  // 4f. Delete entire RAG conversation -> scrubs derived summary in linked Advisor conversation + removes from history
  const delRagConvoRes = await fetch(
    `${baseUrl}/api/rag/conversations/${ragId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    },
  );
  assert.equal(delRagConvoRes.status, 200);
  assert.equal(ragConvosStore.length, 0);
  assert.equal(storedAdvConvo.rag_handoff.shared_summary, "");

  const historyAfterRagDelete = await fetch(
    `${baseUrl}/api/rag/conversations`,
    { headers: { Authorization: `Bearer ${tokenA}` } },
  );
  assert.equal(historyAfterRagDelete.status, 200);
  const historyRagJson = (await historyAfterRagDelete.json()) as any;
  assert.equal(historyRagJson.conversations.length, 0);

  const refetchDeletedRag = await fetch(
    `${baseUrl}/api/rag/conversations/${ragId}`,
    { headers: { Authorization: `Bearer ${tokenA}` } },
  );
  assert.equal(refetchDeletedRag.status, 404);

  // 4g. Delete entire Advisor conversation -> removes from DB & history & returns 404 on subsequent access
  const delAdvConvoRes = await fetch(
    `${baseUrl}/api/conversations/${advConvoId}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenA}` },
    },
  );
  assert.equal(delAdvConvoRes.status, 200);
  assert.equal(advisorConvosStore.length, 0);

  const historyAfterAdvDelete = await fetch(
    `${baseUrl}/api/conversations/session/SF-USER-A/all`,
    { headers: { Authorization: `Bearer ${tokenA}` } },
  );
  assert.equal(historyAfterAdvDelete.status, 200);
  const historyAdvJson = (await historyAfterAdvDelete.json()) as any;
  assert.equal(historyAdvJson.conversations.length, 0);

  const refetchDeletedAdv = await fetch(
    `${baseUrl}/api/conversations/${advConvoId}`,
    { headers: { Authorization: `Bearer ${tokenA}` } },
  );
  assert.equal(refetchDeletedAdv.status, 404);
});
