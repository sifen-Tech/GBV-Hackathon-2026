import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_safepath";
process.env.CONVERSATION_ENCRYPTION_KEY =
  process.env.CONVERSATION_ENCRYPTION_KEY || "0123456789abcdef".repeat(4);
delete process.env.ADDIS_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.VOYAGE_API_KEY;
delete process.env.OPENAI_API_KEY;

import app from "../src/app";
import Advisor from "../src/models/Advisor";
import { Admin } from "../src/models/Admin";
import RagChunk from "../src/models/RagChunk";
import RagConversation from "../src/models/RagConversation";
import RagDocument from "../src/models/RagDocument";
import { Session } from "../src/models/Session";
import { isEncryptedString } from "../src/services/crypto/encryptionService";
import { createSemanticChunks } from "../src/services/rag/chunkingService";
import { extractStructuredFromBuffer } from "../src/services/rag/documentParserService";
import { generateEmbeddings } from "../src/services/rag/embeddingService";
import { generateGroundedRagResponse } from "../src/services/rag/llmSafetyService";
import {
  detectConflictingSources,
  detectPartialCoverage,
  type RetrievedChunk,
} from "../src/services/rag/ragRetrievalService";
import { syncChunkMetadataForDocument } from "../src/services/rag/ragIngestionService";
import {
  getVoiceAndLanguageCapabilities,
  transcribeVoiceAudio,
} from "../src/services/rag/voiceSttService";

function buildMultiPagePdf(pageTexts: string[]): Buffer {
  // Catalog = 1, Pages = 2, Font = 3, then each page takes 2 objects (Page, Content)
  const objects: string[] = [];
  const pageKids: string[] = [];
  let nextObjId = 4;

  const pageObjects: string[] = [];
  for (let i = 0; i < pageTexts.length; i++) {
    const pageId = nextObjId++;
    const contentId = nextObjId++;
    pageKids.push(`${pageId} 0 R`);
    const safeText = pageTexts[i].replace(/[()\\]/g, "\\$&");
    const stream = `BT\n/F1 12 Tf\n72 720 Td\n(${safeText}) Tj\nET`;
    pageObjects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>\nendobj\n`,
    );
    pageObjects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    );
  }

  objects.push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageKids.join(" ")}] /Count ${pageTexts.length} >>\nendobj\n`,
  );
  objects.push(
    "3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  );
  objects.push(...pageObjects);

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

test("PDF extraction preserves page numbers and semantic chunking tracks page metadata without clobbering categories", async (t) => {
  const pdfBuf = buildMultiPagePdf([
    "Medical Support: Emergency wound care and PEP evaluation within 72 hours.",
    "Legal Support: Filing a police report and obtaining a protective court order.",
  ]);

  const structured = await extractStructuredFromBuffer(pdfBuf, "pdf");
  assert.equal(structured.pageCount, 2);
  assert.equal(structured.pages?.length, 2);
  assert.equal(structured.pages?.[0].pageNumber, 1);
  assert.equal(structured.pages?.[1].pageNumber, 2);
  assert.doesNotMatch(structured.text, /--\s*1 of 2\s*--/);

  const chunks = createSemanticChunks(structured.text, {
    defaultCategory: "safety",
    pages: structured.pages,
  });
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].sectionTitle, "Medical Support");
  assert.equal(chunks[0].category, "medical");
  assert.equal(chunks[0].pageNumber, 1);
  assert.equal(chunks[1].sectionTitle, "Legal Support");
  assert.equal(chunks[1].category, "legal");
  assert.equal(chunks[1].pageNumber, 2);

  // Verify syncChunkMetadataForDocument preserves specialized chunk category
  const updateCalls: any[] = [];
  const origUpdateMany = RagChunk.updateMany;
  t.after(() => {
    RagChunk.updateMany = origUpdateMany;
  });
  (RagChunk as any).updateMany = async (filter: any, update: any) => {
    updateCalls.push({ filter, update });
    return { modifiedCount: 1 };
  };

  await syncChunkMetadataForDocument({
    _id: "doc_sync_1",
    title: "Updated Guide",
    language: "en",
    category: "safety",
    approved: true,
    active: true,
  } as any);

  assert.equal(updateCalls.length, 2);
  assert.equal(updateCalls[0].update.$set.category, undefined);
  assert.equal(updateCalls[1].filter.topic, "general_support");
  assert.equal(updateCalls[1].update.$set.category, "safety");
});

test("detectConflictingSources and detectPartialCoverage identify differing rules and missing sub-topics", async () => {
  const chunkA: RetrievedChunk = {
    chunkId: "c1",
    documentId: "doc_policy_v1",
    documentTitle: "2023 Clinic Protocol",
    sectionTitle: "PEP Window",
    topic: "medical",
    content: "Medical staff provide emergency PEP medication free of charge within 72 hours.",
    language: "en",
    category: "medical",
    chunkIndex: 0,
    pageNumber: 1,
    score: 0.88,
    vectorScore: 0.9,
    lexicalScore: 0.8,
  };
  const chunkB: RetrievedChunk = {
    chunkId: "c2",
    documentId: "doc_policy_v2",
    documentTitle: "Regional Circular",
    sectionTitle: "PEP Intake",
    topic: "medical",
    content: "Patients should report within 48 hours and a service fee is required for lab testing.",
    language: "en",
    category: "medical",
    chunkIndex: 0,
    pageNumber: 3,
    score: 0.82,
    vectorScore: 0.84,
    lexicalScore: 0.75,
  };

  const conflict = detectConflictingSources([chunkA, chunkB]);
  assert.equal(conflict.hasConflict, true);
  assert.ok(conflict.conflictDetail);

  const conflictOutcome = await generateGroundedRagResponse({
    userMessage: "How soon should I go to the clinic for PEP and is it free?",
    preferredLanguage: "en",
    detectedLanguage: "en",
    historyMessages: [],
    retrievedChunks: [chunkA, chunkB],
  });
  assert.equal(conflictOutcome.conflictingInformation, true);
  assert.match(conflictOutcome.answer, /differing details|human advisor/i);
  assert.match(conflictOutcome.answer, /Relevant Information/);

  // Partial coverage: user asks about medical + legal when only medical chunk matched
  const partial = detectPartialCoverage(
    "I have injuries needing clinic treatment and I want to know my legal rights in court.",
    [chunkA],
  );
  assert.equal(partial.isPartial, true);
  assert.deepEqual(partial.uncoveredNeeds, ["legal"]);

  const partialOutcome = await generateGroundedRagResponse({
    userMessage: "I have injuries needing clinic treatment and I want to know my legal rights in court.",
    preferredLanguage: "en",
    detectedLanguage: "en",
    historyMessages: [],
    retrievedChunks: [chunkA],
  });
  assert.equal(partialOutcome.partialCoverage, true);
  assert.match(partialOutcome.answer, /Partial coverage notice/i);
  assert.match(partialOutcome.answer, /does not replace professional/i);
});

test("Multilingual RAG chat supports en, am, om, ti, voice transcription without auto-send, RBAC, and AES-256-GCM encryption", async (t) => {
  const docsStore: any[] = [];
  const chunksStore: any[] = [];
  const ragConvosStore: any[] = [];

  const origSessionExists = Session.exists;
  const origSessionFindOne = Session.findOne;
  const origAdminFindOne = Admin.findOne;
  const origAdvisorFind = Advisor.find;
  const origAdvisorFindOne = Advisor.findOne;
  const origRagDocFind = RagDocument.find;
  const origRagChunkFind = RagChunk.find;
  const origRagConvoFindOne = RagConversation.findOne;
  const origRagConvoCreate = RagConversation.create;

  t.after(() => {
    Session.exists = origSessionExists;
    Session.findOne = origSessionFindOne;
    Admin.findOne = origAdminFindOne;
    Advisor.find = origAdvisorFind;
    Advisor.findOne = origAdvisorFindOne;
    RagDocument.find = origRagDocFind;
    RagChunk.find = origRagChunkFind;
    RagConversation.findOne = origRagConvoFindOne;
    RagConversation.create = origRagConvoCreate;
  });

  (Session as any).exists = async (q: any) =>
    q?.safelink_id === "SF-RAG-UPGRADE" ? { _id: "s1" } : null;
  (Session as any).findOne = (q: any) => ({
    select: () => ({
      lean: async () =>
        q?.safelink_id === "SF-RAG-UPGRADE"
          ? { safelink_id: "SF-RAG-UPGRADE", language: "en", token_version: 0 }
          : null,
    }),
  });
  (Admin as any).findOne = () => ({
    select: () => ({ lean: async () => null }),
  });
  (Advisor as any).findOne = (q: any) => ({
    select: () => ({
      lean: async () =>
        q?.advisor_id === "ADV-MED"
          ? {
              advisor_id: "ADV-MED",
              type: "medical",
              name: "Dr. Hana",
              active: true,
              token_version: 0,
            }
          : null,
    }),
  });
  (Advisor as any).find = () => ({
    select: () => ({
      lean: async () => [
        {
          advisor_id: "ADV-MED",
          type: "medical",
          name: "Dr. Hana",
          active: true,
          working_hours: { start: "00:00", end: "23:59" },
        },
        {
          advisor_id: "ADV-LEG",
          type: "legal",
          name: "Abebe Law",
          active: true,
          working_hours: { start: "00:00", end: "23:59" },
        },
        {
          advisor_id: "ADV-PSY",
          type: "psychological",
          name: "Sara Psych",
          active: true,
          working_hours: { start: "00:00", end: "23:59" },
        },
      ],
    }),
  });

  const medText =
    "Medical Support Guide: Survivors experiencing bleeding, pain, or injuries should visit a clinic or hospital promptly for exam and PEP within 72 hours.";
  const legalText =
    "Legal Rights Guide: Survivors have the right to report violence to police, seek a court protection order, and receive free legal aid.";
  const [medVec, legalVec] = (
    await generateEmbeddings([medText, legalText], "document")
  ).embeddings;

  docsStore.push(
    {
      _id: "d_med",
      title: "Medical Care Handbook",
      category: "medical",
      language: "en",
      status: "ready",
      approved: true,
      active: true,
    },
    {
      _id: "d_leg",
      title: "Legal Rights Handbook",
      category: "legal",
      language: "en",
      status: "ready",
      approved: true,
      active: true,
    },
  );
  chunksStore.push(
    {
      _id: "chk_med",
      documentId: "d_med",
      documentTitle: "Medical Care Handbook",
      sectionTitle: "Emergency Care",
      topic: "medical",
      content: medText,
      normalizedContent: medText.toLowerCase(),
      language: "en",
      category: "medical",
      approved: true,
      active: true,
      chunkIndex: 0,
      embedding: medVec,
      embeddingModel: "local-multilingual-v1",
      metadata: { pageNumber: 4 },
    },
    {
      _id: "chk_leg",
      documentId: "d_leg",
      documentTitle: "Legal Rights Handbook",
      sectionTitle: "Police & Court Protection",
      topic: "legal",
      content: legalText,
      normalizedContent: legalText.toLowerCase(),
      language: "en",
      category: "legal",
      approved: true,
      active: true,
      chunkIndex: 0,
      embedding: legalVec,
      embeddingModel: "local-multilingual-v1",
      metadata: { pageNumber: 7 },
    },
  );

  (RagDocument as any).find = (q: any) => ({
    select: () => ({
      lean: async () =>
        docsStore.filter(
          (d) =>
            (q?.approved === undefined || d.approved === q.approved) &&
            (q?.active === undefined || d.active === q.active) &&
            (q?.status === undefined || d.status === q.status),
        ),
    }),
  });
  (RagChunk as any).find = (q: any) => ({
    lean: async () => {
      const ids = q?.documentId?.$in ? new Set(q.documentId.$in) : null;
      return chunksStore.filter(
        (c) =>
          (!ids || ids.has(c.documentId)) &&
          (q?.approved === undefined || c.approved === q.approved) &&
          (q?.active === undefined || c.active === q.active),
      );
    },
  });
  (RagConversation as any).findOne = (q: any) => {
    const found =
      ragConvosStore.find(
        (c) =>
          (!q?.rag_conversation_id ||
            c.rag_conversation_id === q.rag_conversation_id) &&
          (!q?.session_id || c.session_id === q.session_id),
      ) ?? null;
    return {
      sort: async () => found,
      then: (resolve: any, reject: any) =>
        Promise.resolve(found).then(resolve, reject),
    };
  };
  (RagConversation as any).create = async (payload: any) => {
    const rec: any = {
      ...payload,
      save: async () => rec,
    };
    ragConvosStore.push(rec);
    return rec;
  };

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const secret = process.env.JWT_SECRET!;
  const survivorToken = jwt.sign(
    { safelink_id: "SF-RAG-UPGRADE", role: "survivor", token_version: 0 },
    secret,
  );
  const advisorToken = jwt.sign(
    { advisor_id: "ADV-MED", role: "advisor", token_version: 0 },
    secret,
  );

  // 1. RBAC: Advisor token cannot access survivor RAG chat or admin RAG endpoints
  const advisorOnUserRag = await fetch(`${baseUrl}/api/rag/chat`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${advisorToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ message: "test" }),
  });
  assert.equal(advisorOnUserRag.status, 401);

  const survivorOnAdminRag = await fetch(`${baseUrl}/api/admin/rag/documents`, {
    headers: { Authorization: `Bearer ${survivorToken}` },
  });
  assert.equal(survivorOnAdminRag.status, 403);

  // 2. Voice transcription endpoint NEVER writes or auto-sends any RagConversation message
  const formData = new FormData();
  formData.append(
    "audio",
    new Blob([Buffer.from("mock-audio")], { type: "audio/webm" }),
    "voice.webm",
  );
  formData.append("preferred_language", "en");
  const sttRes = await fetch(`${baseUrl}/api/rag/voice/transcribe`, {
    method: "POST",
    headers: { Authorization: `Bearer ${survivorToken}` },
    body: formData,
  });
  assert.equal(sttRes.status, 200);
  const sttJson: any = await sttRes.json();
  assert.equal(sttJson.needsReview, true);
  assert.equal(ragConvosStore.length, 0);

  // 3. Test grounded structured response across all 4 languages (en, am, om, ti)
  const queries: Array<{
    lang: "en" | "am" | "om" | "ti";
    text: string;
    expectedPattern: RegExp;
  }> = [
    {
      lang: "en",
      text: "I have physical injuries and bleeding after an attack, what medical care should I seek?",
      expectedPattern: /Relevant Information/,
    },
    {
      lang: "am",
      text: "አካላዊ ጉዳት እና ህመም አለብኝ፤ የሕክምና እርዳታ እና ክሊኒክ መረጃ እፈልጋለሁ።",
      expectedPattern: /ተዛማጅ መረጃ/,
    },
    {
      lang: "om",
      text: "Miidhaa qaamaa fi dhukkubbii qaba; gargaarsa yaalaa fi hospitaala barbaada.",
      expectedPattern: /Odeeffannoo Barbaachisaa/,
    },
    {
      lang: "ti",
      text: "ኣካላዊ መጉዳእቲን ቃንዛን ኣለኒ፤ ናይ ሕክምና ክንክንን ሆስፒታልን ሓበሬታ እደሊ ኣለኹ።",
      expectedPattern: /ኣገዳሲ ሓበሬታ/,
    },
  ];

  for (const q of queries) {
    const res = await fetch(`${baseUrl}/api/rag/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${survivorToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: q.text,
        preferred_language: q.lang,
        auto_detect_language: false,
      }),
    });
    assert.equal(res.status, 200);
    const json: any = await res.json();
    assert.equal(json.response_language, q.lang);
    assert.equal(json.insufficient_documentation, false);
    assert.ok(json.citations.length >= 1);
    assert.equal(json.citations[0].pageNumber, 4);
    assert.match(json.assistant_message.text, q.expectedPattern);
    assert.equal(
      json.recommendations.some((r: any) => r.advisor_type === "medical"),
      true,
    );
  }

  // 4. Verify stored messages in RagConversation are AES-256-GCM encrypted
  assert.ok(ragConvosStore.length >= 1);
  const storedMsg = ragConvosStore[0].messages[0];
  assert.equal(isEncryptedString(storedMsg.text), true);
  assert.ok(!storedMsg.text.includes("physical injuries"));
});

test("Addis AI Scribe STT replaces Gemini cleanly, authenticates with ADDIS_API_KEY, and supports en/am/om/ti", async (t) => {
  const voiceSrc = fs.readFileSync(
    path.resolve(__dirname, "../src/services/rag/voiceSttService.ts"),
    "utf8",
  );
  assert.equal(voiceSrc.includes("GEMINI_API_KEY"), false);
  assert.equal(voiceSrc.includes("@google/generative-ai"), false);

  let capturedApiKey = "";
  let capturedQuery: URLSearchParams | null = null;
  let capturedMultipartBody = "";
  let mockStatus = 200;
  let mockBody: Record<string, any> = {};

  const sttServer = http.createServer((req, res) => {
    capturedApiKey = String(req.headers["x-api-key"] || "");
    const u = new URL(req.url || "/", "http://127.0.0.1");
    capturedQuery = u.searchParams;
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      capturedMultipartBody = Buffer.concat(chunks).toString("utf8");
      res.writeHead(mockStatus, { "Content-Type": "application/json" });
      res.end(JSON.stringify(mockBody));
    });
  });

  await new Promise<void>((resolve) =>
    sttServer.listen(0, "127.0.0.1", resolve),
  );
  t.after(() => sttServer.close());
  const sttPort = (sttServer.address() as any).port;

  const prevAddisKey = process.env.ADDIS_API_KEY;
  const prevAddisSttUrl = process.env.ADDIS_STT_URL;
  process.env.ADDIS_API_KEY = "sk_test_addis_stt_key";
  process.env.ADDIS_STT_URL = `http://127.0.0.1:${sttPort}/api/v1/scribe/transcribe`;

  t.after(() => {
    if (prevAddisKey) process.env.ADDIS_API_KEY = prevAddisKey;
    else delete process.env.ADDIS_API_KEY;
    if (prevAddisSttUrl) process.env.ADDIS_STT_URL = prevAddisSttUrl;
    else delete process.env.ADDIS_STT_URL;
  });

  const caps = getVoiceAndLanguageCapabilities();
  assert.equal(caps.stt_provider, "addis_scribe");
  for (const lang of ["en", "am", "om", "ti"] as const) {
    const cap = caps.languages.find((l) => l.language === lang);
    assert.equal(cap?.stt_server_supported, true);
    assert.equal(cap?.stt_support_level, "supported");
  }

  mockBody = {
    data: {
      text: "የሕክምና እርዳታ እና ክሊኒክ መረጃ እፈልጋለሁ",
      seconds: 2.1,
    },
  };

  const result = await transcribeVoiceAudio({
    buffer: Buffer.from("fake-webm-bytes"),
    mimeType: "audio/webm;codecs=opus",
    preferredLanguage: "am",
  });

  assert.equal(result.ok, true);
  assert.equal(result.provider, "addis_scribe");
  assert.equal(result.detectedLanguage, "am");
  assert.equal(result.needsReview, true);
  assert.equal(result.transcript, "የሕክምና እርዳታ እና ክሊኒክ መረጃ እፈልጋለሁ");
  assert.equal(capturedApiKey, "sk_test_addis_stt_key");
  assert.equal(capturedQuery?.get("backend"), "turbo");
  assert.equal(capturedQuery?.get("language"), "am");
  assert.ok(capturedQuery?.get("request_id"));
  assert.match(capturedMultipartBody, /name="audio"; filename="recording\.webm"/);

  // Error handling check (e.g. short audio rejected with HTTP 422)
  mockStatus = 422;
  mockBody = {
    error: {
      code: "INVALID_AUDIO",
      message: "Audio must contain at least 0.2 seconds of finite samples.",
    },
  };
  const errResult = await transcribeVoiceAudio({
    buffer: Buffer.from("tiny"),
    mimeType: "audio/webm",
    preferredLanguage: "en",
  });
  assert.equal(errResult.ok, false);
  assert.equal(errResult.provider, "addis_scribe");
  assert.match(errResult.message, /0\.2 seconds/);
});
