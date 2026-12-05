import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import zlib from "node:zlib";
import jwt from "jsonwebtoken";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_safepath";
process.env.CONVERSATION_ENCRYPTION_KEY =
  process.env.CONVERSATION_ENCRYPTION_KEY || "0123456789abcdef".repeat(4);
delete process.env.ADDIS_API_KEY;
delete process.env.GEMINI_API_KEY;
delete process.env.VOYAGE_API_KEY;
delete process.env.OPENAI_API_KEY;

import app from "../app";
import { Admin } from "../models/Admin";
import Advisor from "../models/Advisor";
import Conversation from "../models/Conversation";
import RagChunk from "../models/RagChunk";
import RagConversation from "../models/RagConversation";
import RagDocument from "../models/RagDocument";
import { Session } from "../models/Session";
import { createSemanticChunks } from "../services/rag/chunkingService";
import { extractTextFromBuffer } from "../services/rag/documentParserService";
import {
  cosineSimilarity,
  generateEmbeddings,
  generateLocalMultilingualEmbedding,
} from "../services/rag/embeddingService";
import {
  classifyDocumentCategory,
  detectLanguage,
  isVagueHelpRequest,
  normalizeText,
} from "../services/rag/languageService";
import { generateGroundedRagResponse } from "../services/rag/llmSafetyService";
import { recommendAdvisors } from "../services/rag/advisorRecommendationService";
import { retrieveRelevantChunks } from "../services/rag/ragRetrievalService";
import {
  getVoiceAndLanguageCapabilities,
  transcribeVoiceAudio,
} from "../services/rag/voiceSttService";

// Build a valid single-page PDF buffer containing text
function buildMinimalPdfBuffer(text: string): Buffer {
  const safeText = text.replace(/[()\\]/g, "\\$&");
  const contentStream = `BT\n/F1 12 Tf\n72 720 Td\n(${safeText}) Tj\nET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, "utf8")} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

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

// Build a minimal valid DOCX (ZIP archive with word/document.xml)
function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildMinimalZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const compressed = zlib.deflateRawSync(entry.data);
    const crc = crc32(entry.data);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    localParts.push(localHeader, compressed);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + compressed.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function buildMinimalDocxBuffer(text: string): Buffer {
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>${text}</w:t></w:r></w:p>
  </w:body>
</w:document>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  return buildMinimalZip([
    { name: "[Content_Types].xml", data: Buffer.from(contentTypes, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(rels, "utf8") },
    { name: "word/document.xml", data: Buffer.from(xml, "utf8") },
  ]);
}

// ----------------------------------------------------------------------------
// 1. Language detection & normalization
// ----------------------------------------------------------------------------
test("detectLanguage accurately distinguishes English, Amharic, Afaan Oromo, and Tigrigna", () => {
  const enRes = detectLanguage(
    "I need legal help and police protection order information.",
  );
  assert.equal(enRes.language, "en");

  const amRes = detectLanguage(
    "የሕግ እርዳታ እና የጥበቃ መብት መረጃ እፈልጋለሁ፤ በጣም ጨንቆኛል።",
  );
  assert.equal(amRes.language, "am");

  const omRes = detectLanguage(
    "Gargaarsa seeraa fi mirga eegumsaa poolisii biratti argachuu barbaada.",
  );
  assert.equal(omRes.language, "om");

  const tiRes = detectLanguage(
    "ኣብ ቤት ፍርዲ ናይ ሕጊ ሓገዝን ሓለዋን ከመይ ክረክብ ከም ዝኽእል ክፈልጥ እደሊ ኣለኹ።",
  );
  assert.equal(tiRes.language, "ti");

  assert.equal(normalizeText("\uFEFF  Hello\r\n\r\n\r\nworld  "), "\uFEFF  Hello\n\nworld".replace(/^\uFEFF\s+/, ""));
});

// ----------------------------------------------------------------------------
// 2. PDF, DOCX, TXT extraction + semantic chunking + category identification
// ----------------------------------------------------------------------------
test("extractTextFromBuffer parses TXT, PDF, and DOCX files and createSemanticChunks splits cleanly", async () => {
  const txtBuf = Buffer.from(
    "\uFEFFSafePath Legal Guide.\n\nSurvivors have the right to file a police report and request a court protection order.",
    "utf8",
  );
  const txtOut = await extractTextFromBuffer(txtBuf, "txt");
  assert.match(txtOut, /Survivors have the right to file a police report/);
  assert.equal(classifyDocumentCategory(txtOut), "legal");

  const pdfBuf = buildMinimalPdfBuffer(
    "Medical guidance for post-exposure prophylaxis PEP within 72 hours at a clinic.",
  );
  const pdfOut = await extractTextFromBuffer(pdfBuf, "pdf");
  assert.match(pdfOut, /Medical guidance/);
  assert.equal(classifyDocumentCategory(pdfOut), "medical");

  const docxBuf = buildMinimalDocxBuffer(
    "Psychological support helps survivors cope with trauma, anxiety, and emotional distress.",
  );
  const docxOut = await extractTextFromBuffer(docxBuf, "docx");
  assert.match(docxOut, /Psychological support helps survivors cope/);
  assert.equal(classifyDocumentCategory(docxOut), "psychological");

  const longDoc = Array.from(
    { length: 20 },
    (_, i) =>
      `Paragraph ${i + 1}. SafePath provides confidential trauma-informed guidance on legal rights, medical care, and psychological coping strategies.`,
  ).join("\n\n");
  const chunks = createSemanticChunks(longDoc, {
    chunkSize: 400,
    chunkOverlap: 80,
  });
  assert.ok(chunks.length >= 4);
  for (const ch of chunks) {
    assert.ok(ch.charCount > 0 && ch.charCount <= 400);
    assert.ok(ch.tokenEstimate > 0);
  }
});

// ----------------------------------------------------------------------------
// 3. Multilingual embeddings & cross-lingual retrieval similarity
// ----------------------------------------------------------------------------
test("cross-lingual local embeddings align Amharic, Afaan Oromo, and Tigrigna queries with English docs", async () => {
  const legalDoc =
    "Legal Guide: How to file a police report, obtain a court protection order, and access legal aid.";
  const medicalDoc =
    "Medical Guide: Emergency healthcare, wound treatment, STI testing, and PEP medication at a hospital.";

  const batch = await generateEmbeddings([legalDoc, medicalDoc], "document");
  assert.equal(batch.embeddings.length, 2);
  assert.equal(batch.dimensions, 384);

  const queries = [
    "የሕግ መብት እና የፖሊስ ሪፖርት መረጃ እፈልጋለሁ", // Amharic legal query
    "Poolisii biratti gabaasaa fi gargaarsa seeraa barbaada", // Afaan Oromo legal query
    "ናይ ሕጊ መሰልን ናብ ፖሊስ ምሕባርን እደሊ", // Tigrigna legal query
  ];

  for (const q of queries) {
    const qVec = generateLocalMultilingualEmbedding(q);
    const simLegal = cosineSimilarity(qVec, batch.embeddings[0]);
    const simMedical = cosineSimilarity(qVec, batch.embeddings[1]);
    assert.ok(
      simLegal > simMedical,
      `Expected cross-lingual legal similarity (${simLegal}) > medical (${simMedical}) for query: ${q}`,
    );
  }
});

// ----------------------------------------------------------------------------
// 4. Advisor recommendation engine (single, multiple, uncertain, danger)
// ----------------------------------------------------------------------------
const mockAvailability = {
  legal: {
    advisor_type: "legal" as const,
    available_now: true,
    active_count: 1,
    in_hours_count: 1,
    status: "available" as const,
    sample_advisor_name: "Abebe Legal",
    working_hours: { start: "08:00", end: "18:00" },
  },
  psychological: {
    advisor_type: "psychological" as const,
    available_now: true,
    active_count: 1,
    in_hours_count: 1,
    status: "available" as const,
    sample_advisor_name: "Hanna Psych",
    working_hours: { start: "08:00", end: "18:00" },
  },
  medical: {
    advisor_type: "medical" as const,
    available_now: true,
    active_count: 1,
    in_hours_count: 1,
    status: "available" as const,
    sample_advisor_name: "Dr. Dawit Med",
    working_hours: { start: "00:00", end: "23:59" },
  },
};

test("recommendAdvisors handles Legal-only, Psychological-only, Medical-only, multi-advisor, and uncertain queries", async () => {
  const legalOnly = await recommendAdvisors({
    userMessage: "I want to know my legal rights and how to get a court protection order from a lawyer.",
    retrievedChunks: [],
    responseLanguage: "en",
    availabilityOverride: mockAvailability,
  });
  assert.deepEqual(
    legalOnly.recommendations.map((r) => r.advisor_type),
    ["legal"],
  );

  const psychOnly = await recommendAdvisors({
    userMessage: "I have been having nightmares, panic attacks, anxiety, and feeling overwhelmed.",
    retrievedChunks: [],
    responseLanguage: "en",
    availabilityOverride: mockAvailability,
  });
  assert.deepEqual(
    psychOnly.recommendations.map((r) => r.advisor_type),
    ["psychological"],
  );

  const medOnly = await recommendAdvisors({
    userMessage: "I have bleeding and pain from an injury and need clinic examination and medication.",
    retrievedChunks: [],
    responseLanguage: "en",
    availabilityOverride: mockAvailability,
  });
  assert.deepEqual(
    medOnly.recommendations.map((r) => r.advisor_type),
    ["medical"],
  );

  const multi = await recommendAdvisors({
    userMessage:
      "I survived sexual assault yesterday, I have physical pain and bleeding, I feel terrified and traumatized, and I want to report it to police.",
    retrievedChunks: [],
    responseLanguage: "en",
    availabilityOverride: mockAvailability,
  });
  const multiTypes = new Set(multi.recommendations.map((r) => r.advisor_type));
  assert.ok(multiTypes.has("medical"));
  assert.ok(multiTypes.has("psychological"));
  assert.ok(multiTypes.has("legal"));

  const uncertain = await recommendAdvisors({
    userMessage: "Hello, I don't know where to start.",
    retrievedChunks: [],
    responseLanguage: "ti",
    availabilityOverride: mockAvailability,
  });
  assert.equal(uncertain.uncertain, true);
  assert.equal(uncertain.needs_clarification, true);
  assert.ok(uncertain.clarifying_question);
  assert.equal(uncertain.all_advisors.length, 3);

  const danger = await recommendAdvisors({
    userMessage: "He is outside with a knife and threatened to kill me right now!",
    retrievedChunks: [],
    responseLanguage: "en",
    availabilityOverride: mockAvailability,
  });
  assert.equal(danger.immediate_danger, true);
});

// ----------------------------------------------------------------------------
// 5. Grounded fallback safety & insufficient documentation transparency
// ----------------------------------------------------------------------------
test("generateGroundedRagResponse refuses to invent info when no docs match and warns accurately on danger", async () => {
  const emptyRes = await generateGroundedRagResponse({
    userMessage: "What is the exact dosage of medicine X?",
    preferredLanguage: "am",
    detectedLanguage: "en",
    historyMessages: [],
    retrievedChunks: [],
  });
  assert.equal(emptyRes.insufficientDocumentation, true);
  assert.match(emptyRes.answer, /ሰነድ|አልፈጥርም/);

  const dangerRes = await generateGroundedRagResponse({
    userMessage: "I am in immediate danger right now, he has a weapon.",
    preferredLanguage: "en",
    detectedLanguage: "en",
    historyMessages: [],
    retrievedChunks: [],
  });
  assert.equal(dangerRes.immediateDanger, true);
  assert.match(dangerRes.answer, /NOT automatically contacted emergency services/);

  // Vague/general help requests must invite clarification warmly without PII and without insufficient-docs fallback
  for (const vagueMsg of [
    "Can I get help?",
    "I need help.",
    "Can you help me?",
    "I have a problem.",
    "እርዳታ እፈልጋለሁ",
    "Gargaarsa barbaada",
    "ሓገዝ እደሊ",
  ]) {
    assert.equal(isVagueHelpRequest(vagueMsg), true, `Expected vague: ${vagueMsg}`);
    const vagueRes = await generateGroundedRagResponse({
      userMessage: vagueMsg,
      preferredLanguage: "en",
      detectedLanguage: "en",
      historyMessages: [],
      retrievedChunks: [],
    });
    assert.equal(vagueRes.insufficientDocumentation, false);
    assert.equal(vagueRes.needsClarification, true);
    assert.equal(vagueRes.llmRecommendations.length, 0);
    assert.match(vagueRes.answer, /what kind of help/i);
    assert.match(vagueRes.answer, /personal identifying information/i);
    assert.doesNotMatch(vagueRes.answer, /Legal Advisor|Medical Advisor|Psychological Advisor/i);
    assert.doesNotMatch(vagueRes.answer, /do not have enough verified/i);
  }

  // Specific out-of-scope questions must NOT be treated as vague help requests
  for (const specificOos of [
    "What is the weather forecast in Tokyo next week?",
    "What is the exact dosage of medicine X?",
    "How do I apply for a passport?",
  ]) {
    assert.equal(isVagueHelpRequest(specificOos), false, `Expected specific: ${specificOos}`);
  }
});

// ----------------------------------------------------------------------------
// 6. Honest STT capabilities verification
// ----------------------------------------------------------------------------
test("voiceSttService reports capabilities honestly and rejects unsupported OpenAI Whisper om/ti", async () => {
  const capsUnconfigured = getVoiceAndLanguageCapabilities();
  assert.equal(capsUnconfigured.stt_provider, "none");
  assert.equal(capsUnconfigured.languages.length, 4);
  for (const langCap of capsUnconfigured.languages) {
    assert.equal(langCap.stt_server_supported, false);
    assert.equal(langCap.tts_server_supported, false);
  }

  process.env.OPENAI_API_KEY = "dummy_test_key";
  try {
    const capsOpenAi = getVoiceAndLanguageCapabilities();
    const omCap = capsOpenAi.languages.find((l) => l.language === "om");
    const tiCap = capsOpenAi.languages.find((l) => l.language === "ti");
    const enCap = capsOpenAi.languages.find((l) => l.language === "en");
    assert.equal(omCap?.stt_support_level, "unsupported");
    assert.equal(tiCap?.stt_support_level, "unsupported");
    assert.equal(enCap?.stt_support_level, "supported");

    const omTranscribe = await transcribeVoiceAudio({
      buffer: Buffer.from("fake-audio"),
      mimeType: "audio/webm",
      preferredLanguage: "om",
    });
    assert.equal(omTranscribe.ok, false);
    assert.equal(omTranscribe.supportLevel, "unsupported");
  } finally {
    delete process.env.OPENAI_API_KEY;
  }
});

// ----------------------------------------------------------------------------
// 7. End-to-End HTTP + Retrieval + Consent Handoff Integration Tests
// ----------------------------------------------------------------------------
test("HTTP API end-to-end: rejects General Advisor, gates active/approved docs, runs RAG chat & enforces consent handoff", async (t) => {
  // Stub Mongoose models in-memory so the full Express router/controller/service stack executes deterministically offline
  const docsStore: any[] = [];
  const chunksStore: any[] = [];
  const ragConvosStore: any[] = [];
  const advisorConvosStore: any[] = [];

  const origSessionExists = Session.exists;
  const origSessionFindOne = Session.findOne;
  const origAdminFindOne = Admin.findOne;
  const origAdvisorFind = Advisor.find;
  const origAdvisorFindOne = Advisor.findOne;
  const origRagDocFind = RagDocument.find;
  const origRagDocCount = RagDocument.countDocuments;
  const origRagDocCreate = RagDocument.create;
  const origRagDocFindById = RagDocument.findById;
  const origRagDocDeleteOne = RagDocument.deleteOne;
  const origRagChunkFind = RagChunk.find;
  const origRagChunkDeleteMany = RagChunk.deleteMany;
  const origRagChunkInsertMany = RagChunk.insertMany;
  const origRagChunkUpdateMany = RagChunk.updateMany;
  const origRagChunkCount = RagChunk.countDocuments;
  const origRagConvoFindOne = RagConversation.findOne;
  const origRagConvoCreate = RagConversation.create;
  const origConvoCreate = Conversation.create;
  const origConvoAggregate = Conversation.aggregate;

  t.after(() => {
    Session.exists = origSessionExists;
    Session.findOne = origSessionFindOne;
    Admin.findOne = origAdminFindOne;
    Advisor.find = origAdvisorFind;
    Advisor.findOne = origAdvisorFindOne;
    RagDocument.find = origRagDocFind;
    RagDocument.countDocuments = origRagDocCount;
    RagDocument.create = origRagDocCreate;
    RagDocument.findById = origRagDocFindById;
    RagDocument.deleteOne = origRagDocDeleteOne;
    RagChunk.find = origRagChunkFind;
    RagChunk.deleteMany = origRagChunkDeleteMany;
    RagChunk.insertMany = origRagChunkInsertMany;
    RagChunk.updateMany = origRagChunkUpdateMany;
    RagChunk.countDocuments = origRagChunkCount;
    RagConversation.findOne = origRagConvoFindOne;
    RagConversation.create = origRagConvoCreate;
    Conversation.create = origConvoCreate;
    Conversation.aggregate = origConvoAggregate;
  });

  // Session & Admin stubs
  (Session as any).exists = async (q: any) =>
    q?.safelink_id === "SF-TEST-001" ? { _id: "sess1" } : null;
  (Session as any).findOne = (q: any) => ({
    select: () => ({
      lean: async () =>
        q?.safelink_id === "SF-TEST-001"
          ? { safelink_id: "SF-TEST-001", language: "en", token_version: 0 }
          : null,
    }),
  });
  (Admin as any).findOne = (q: any) => ({
    select: () => ({
      lean: async () =>
        q?.admin_id === "ADM-1"
          ? { admin_id: "ADM-1", name: "Test Admin", email: "admin@safepath.org", token_version: 0 }
          : null,
    }),
  });

  // Advisor stubs (ONLY 3 types)
  const testAdvisors = [
    {
      advisor_id: "ADV-LEG-1",
      type: "legal",
      name: "Selam Legal",
      active: true,
      working_hours: { start: "00:00", end: "23:59" },
    },
    {
      advisor_id: "ADV-PSY-1",
      type: "psychological",
      name: "Meron Psych",
      active: true,
      working_hours: { start: "00:00", end: "23:59" },
    },
    {
      advisor_id: "ADV-MED-1",
      type: "medical",
      name: "Dr. Abel Med",
      active: true,
      working_hours: { start: "00:00", end: "23:59" },
    },
  ];
  (Advisor as any).find = (q: any) => {
    const filtered = testAdvisors.filter((a) => {
      if (q?.active !== undefined && a.active !== q.active) return false;
      if (q?.type?.$in && !q.type.$in.includes(a.type)) return false;
      if (typeof q?.type === "string" && a.type !== q.type) return false;
      return true;
    });
    const chain: any = {
      select: () => chain,
      lean: async () => filtered,
      then: (resolve: any, reject: any) =>
        Promise.resolve(filtered).then(resolve, reject),
    };
    return chain;
  };
  (Advisor as any).findOne = async (q: any) =>
    testAdvisors.find((a) => a.type === q?.type && a.active === true) ?? null;

  (Conversation as any).aggregate = async () => [];
  (Conversation as any).create = async (payload: any) => {
    const created = { ...payload, _id: `convo_${advisorConvosStore.length + 1}` };
    advisorConvosStore.push(created);
    return created;
  };

  // Seed 2 RAG documents: 1 active+approved legal doc, 1 INACTIVE medical doc (must NOT be retrieved!)
  const legalText =
    "Ethiopian Legal Protection Guide: Survivors can report incidents to the local police station and request a protective order from family or criminal court with free legal aid.";
  const inactiveMedText =
    "Secret Draft Medical Protocol: Do not retrieve inactive draft documents.";

  const [legalVec] = (await generateEmbeddings([legalText], "document")).embeddings;
  const [inactiveVec] = (await generateEmbeddings([inactiveMedText], "document")).embeddings;

  docsStore.push(
    {
      _id: "doc_legal_1",
      title: "Legal Rights & Protection Guide",
      category: "legal",
      language: "en",
      status: "ready",
      approved: true,
      active: true,
    },
    {
      _id: "doc_inactive_1",
      title: "Inactive Medical Draft",
      category: "medical",
      language: "en",
      status: "ready",
      approved: true,
      active: false,
    },
  );
  chunksStore.push(
    {
      _id: "chk_1",
      documentId: "doc_legal_1",
      documentTitle: "Legal Rights & Protection Guide",
      content: legalText,
      normalizedContent: legalText.toLowerCase(),
      language: "en",
      category: "legal",
      approved: true,
      active: true,
      chunkIndex: 0,
      embedding: legalVec,
      embeddingModel: "local-multilingual-v1",
    },
    {
      _id: "chk_2",
      documentId: "doc_inactive_1",
      documentTitle: "Inactive Medical Draft",
      content: inactiveMedText,
      normalizedContent: inactiveMedText.toLowerCase(),
      language: "en",
      category: "medical",
      approved: true,
      active: false,
      chunkIndex: 0,
      embedding: inactiveVec,
      embeddingModel: "local-multilingual-v1",
    },
  );

  (RagDocument as any).find = (q: any) => {
    const filtered = docsStore.filter((d) => {
      if (q?.approved !== undefined && d.approved !== q.approved) return false;
      if (q?.active !== undefined && d.active !== q.active) return false;
      if (q?.status !== undefined && d.status !== q.status) return false;
      if (q?.category && d.category !== q.category) return false;
      if (q?.language && d.language !== q.language) return false;
      return true;
    });
    const chain: any = {
      select: () => chain,
      sort: () => chain,
      lean: async () => filtered,
    };
    return chain;
  };
  (RagDocument as any).countDocuments = async () => docsStore.length;
  (RagDocument as any).create = async (doc: any) => {
    const record: any = {
      ...doc,
      _id: `doc_${docsStore.length + 1}`,
      createdAt: new Date(),
      updatedAt: new Date(),
      save: async () => record,
    };
    docsStore.push(record);
    return record;
  };
  (RagDocument as any).findById = async (id: string) =>
    docsStore.find((d) => d._id === id) ?? null;
  (RagDocument as any).deleteOne = async (q: any) => {
    const idx = docsStore.findIndex((d) => d._id === q?._id);
    if (idx >= 0) docsStore.splice(idx, 1);
    return { deletedCount: idx >= 0 ? 1 : 0 };
  };

  (RagChunk as any).find = (q: any) => {
    const allowedIds = q?.documentId?.$in ? new Set(q.documentId.$in) : null;
    const filtered = chunksStore.filter((c) => {
      if (allowedIds && !allowedIds.has(c.documentId)) return false;
      if (q?.approved !== undefined && c.approved !== q.approved) return false;
      if (q?.active !== undefined && c.active !== q.active) return false;
      return true;
    });
    const chain: any = {
      select: () => chain,
      sort: () => chain,
      limit: () => chain,
      lean: async () => filtered,
    };
    return chain;
  };
  (RagChunk as any).deleteMany = async (q: any) => {
    for (let i = chunksStore.length - 1; i >= 0; i--) {
      if (chunksStore[i].documentId === q?.documentId) chunksStore.splice(i, 1);
    }
  };
  (RagChunk as any).insertMany = async (rows: any[]) => {
    chunksStore.push(...rows);
  };
  (RagChunk as any).updateMany = async (q: any, update: any) => {
    const setObj = update?.$set || {};
    let modifiedCount = 0;
    for (const c of chunksStore) {
      if (c.documentId === q?.documentId) {
        Object.assign(c, setObj);
        modifiedCount += 1;
      }
    }
    return { modifiedCount };
  };
  (RagChunk as any).countDocuments = async () => chunksStore.length;

  (RagConversation as any).findOne = (q: any) => {
    const found =
      ragConvosStore.find((c) => {
        if (q?.rag_conversation_id && c.rag_conversation_id !== q.rag_conversation_id)
          return false;
        if (q?.session_id && c.session_id !== q.session_id) return false;
        if (q?.deleted_for_user?.$ne === true && c.deleted_for_user === true)
          return false;
        return true;
      }) ?? null;
    const chain: any = {
      sort: () => chain,
      lean: async () => found,
      then: (resolve: any, reject: any) => Promise.resolve(found).then(resolve, reject),
    };
    return chain;
  };
  (RagConversation as any).create = async (payload: any) => {
    const record: any = {
      ...payload,
      save: async () => record,
    };
    ragConvosStore.push(record);
    return record;
  };

  // Start ephemeral HTTP server
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());

  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const survivorToken = jwt.sign(
    { sub: "SF-TEST-001", id: "SF-TEST-001", role: "survivor", token_version: 0 },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );

  // 7a. Capabilities check
  const capRes = await fetch(`${baseUrl}/api/rag/capabilities`);
  assert.equal(capRes.status, 200);
  const capJson = (await capRes.json()) as any;
  assert.deepEqual(capJson.human_advisors_only, [
    "legal",
    "psychological",
    "medical",
  ]);
  assert.equal(capJson.general_advisor_replaced_by_rag, true);

  // 7b. Reject General Advisor creation & request (authenticated survivor)
  const reqConvGeneral = await fetch(`${baseUrl}/api/conversations/request`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${survivorToken}`,
    },
    body: JSON.stringify({ advisor_type: "general" }),
  });
  assert.equal(reqConvGeneral.status, 400);

  const reqAdvGeneral = await fetch(`${baseUrl}/api/advisor/request`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${survivorToken}`,
    },
    body: JSON.stringify({ advisor_type: "general" }),
  });
  assert.equal(reqAdvGeneral.status, 400);

  // 7c. Inactive doc must NOT be retrieved by RAG retrieval
  const retrievedDraftCheck = await retrieveRelevantChunks({
    query: "Secret Draft Medical Protocol",
  });
  assert.equal(
    retrievedDraftCheck.some((c) => c.documentId === "doc_inactive_1"),
    false,
  );

  // 7d. Cross-lingual RAG chat: Amharic legal query retrieves English Legal doc & recommends Legal Advisor
  const chatRes = await fetch(`${baseUrl}/api/rag/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${survivorToken}`,
    },
    body: JSON.stringify({
      preferred_language: "am",
      auto_detect_language: false,
      message: "የሕግ መብት እና የፖሊስ ሪፖርት መረጃ እፈልጋለሁ",
    }),
  });
  assert.equal(chatRes.status, 200);
  const chatJson = (await chatRes.json()) as any;
  assert.equal(chatJson.response_language, "am");
  assert.ok(chatJson.citations.length >= 1);
  assert.equal(chatJson.citations[0].documentId, "doc_legal_1");
  assert.ok(
    chatJson.recommendations.some((r: any) => r.advisor_type === "legal"),
  );

  const ragConvoId = chatJson.rag_conversation_id;

  // 7e. Enforce consent before connecting to human advisor
  const noConsentRes = await fetch(
    `${baseUrl}/api/rag/conversations/${ragConvoId}/connect`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${survivorToken}`,
      },
      body: JSON.stringify({
        advisor_type: "legal",
        consent_given: false,
      }),
    },
  );
  assert.equal(noConsentRes.status, 400);

  // 7f. Connect with explicit consent -> creates human advisor conversation preserving language & consented summary
  const consentRes = await fetch(
    `${baseUrl}/api/rag/conversations/${ragConvoId}/connect`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${survivorToken}`,
      },
      body: JSON.stringify({
        advisor_type: "legal",
        consent_given: true,
        consent_scope: "summary",
        shared_summary: "Need guidance on filing a police report.",
        preferred_language: "am",
      }),
    },
  );
  assert.equal(consentRes.status, 201);
  const consentJson = (await consentRes.json()) as any;
  assert.equal(consentJson.conversation.advisor_type, "legal");
  assert.equal(consentJson.conversation.preferred_language, "am");
  assert.equal(consentJson.conversation.rag_handoff.consent_given, true);
  assert.ok(
    consentJson.conversation.messages.some((m: any) =>
      m.text.includes("Need guidance on filing a police report."),
    ),
  );

  // 7g. Admin TXT document upload end-to-end (with signed Admin JWT)
  const adminToken = jwt.sign(
    { sub: "ADM-1", id: "ADM-1", role: "admin", token_version: 0 },
    process.env.JWT_SECRET!,
    { expiresIn: "1h" },
  );
  const form = new FormData();
  form.append("title", "Tigrigna Medical Aid Guide");
  form.append("description", "Medical care steps in Tigrigna");
  form.append("language", "auto");
  form.append("category", "auto");
  form.append(
    "file",
    new Blob(
      ["ኣብ ሆስፒታል ናይ ሕክምና ምርመራን መድሓኒትን ብቕልጡፍ ምርካብ ኣገዳሲ እዩ።"],
      { type: "text/plain" },
    ),
    "medical-ti.txt",
  );

  const uploadRes = await fetch(`${baseUrl}/api/admin/rag/documents`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form,
  });
  assert.equal(uploadRes.status, 201);
  const uploadJson = (await uploadRes.json()) as any;
  assert.equal(uploadJson.document.status, "ready");
  assert.equal(uploadJson.document.detectedLanguage, "ti");
  assert.equal(uploadJson.document.detectedCategory, "medical");
  assert.equal(uploadJson.document.uploadedByAdminId, "ADM-1");
  assert.ok(uploadJson.document.chunkCount >= 1);

  // Deactivate the uploaded doc -> verify retrieval respects active=false
  const deactivateRes = await fetch(
    `${baseUrl}/api/admin/rag/documents/${uploadJson.document._id}/active`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ active: false }),
    },
  );
  assert.equal(deactivateRes.status, 200);
  const deactChunks = await retrieveRelevantChunks({
    query: "ኣብ ሆስፒታል ናይ ሕክምና ምርመራ",
  });
  assert.equal(
    deactChunks.some((c) => c.documentId === uploadJson.document._id),
    false,
  );

  // Clean up Tigrigna uploaded file from disk via DELETE endpoint
  const delRes = await fetch(
    `${baseUrl}/api/admin/rag/documents/${uploadJson.document._id}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    },
  );
  assert.equal(delRes.status, 200);
  assert.equal(
    chunksStore.some((c) => c.documentId === uploadJson.document._id),
    false,
  );

  // 7h. Multi-section document: topic-based chunking + Top-K<=3 + 5 required test queries E2E
  const multiSectionContent = [
    "SafePath RAG Test Document",
    "",
    "Medical Support: Survivors of gender-based violence may need medical care. Recommended advisor: Medical Advisor.",
    "",
    "Psychological Support: Survivors may experience fear, stress, anxiety, or trauma. Recommended advisor: Psychological Advisor.",
    "",
    "Legal Support: Survivors have the right to seek legal assistance. Recommended advisor: Legal Advisor.",
    "",
    "Multiple Support Needs: A survivor may need medical, psychological, and legal assistance. Recommended advisors: Medical, Psychological, and Legal Advisors.",
  ].join("\n");

  const multiForm = new FormData();
  multiForm.append("title", "test document");
  multiForm.append("description", "Multi-section SafePath RAG guide");
  multiForm.append("language", "en");
  multiForm.append("category", "psychological");
  multiForm.append(
    "file",
    new Blob([multiSectionContent], { type: "text/plain" }),
    "SafePath_RAG_Test.txt",
  );

  const uploadMultiRes = await fetch(`${baseUrl}/api/admin/rag/documents`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: multiForm,
  });
  assert.equal(uploadMultiRes.status, 201);
  const uploadMultiJson = (await uploadMultiRes.json()) as any;
  assert.equal(uploadMultiJson.document.chunkCount, 4);

  const storedMultiChunks = chunksStore.filter(
    (c) => c.documentId === uploadMultiJson.document._id,
  );
  assert.equal(storedMultiChunks.length, 4);
  assert.deepEqual(
    storedMultiChunks.map((c) => c.topic),
    ["medical", "psychological", "legal", "multi_need"],
  );

  const runIsolatedQuery = async (message: string, ragConvoIdOverride?: string) => {
    let targetConvoId = ragConvoIdOverride;
    if (!targetConvoId) {
      const newConvoRes = await fetch(`${baseUrl}/api/rag/conversations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${survivorToken}`,
        },
        body: JSON.stringify({
          preferred_language: "en",
        }),
      });
      assert.equal(newConvoRes.status, 201);
      const newConvoJson = (await newConvoRes.json()) as any;
      targetConvoId = newConvoJson.conversation.rag_conversation_id;
    }
    const chatRes = await fetch(`${baseUrl}/api/rag/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${survivorToken}`,
      },
      body: JSON.stringify({
        rag_conversation_id: targetConvoId,
        preferred_language: "en",
        message,
      }),
    });
    assert.equal(chatRes.status, 200);
    return (await chatRes.json()) as any;
  };

  // Q1: Injuries after experiencing violence -> Medical only
  const q1Json = await runIsolatedQuery(
    "I have injuries after experiencing violence. Who can help me?",
  );
  assert.ok(q1Json.citations.length >= 1 && q1Json.citations.length <= 3);
  assert.equal(q1Json.citations[0].sectionTitle, "Medical Support");
  assert.deepEqual(
    q1Json.recommendations.map((r: any) => r.advisor_type),
    ["medical"],
  );
  assert.doesNotMatch(q1Json.assistant_message.text, /Recommended advisor:/i);
  assert.doesNotMatch(q1Json.assistant_message.text, /Legal Support:/i);

  // Q2: Anxious and emotionally distressed -> Psychological only
  const q2Json = await runIsolatedQuery(
    "I feel anxious and emotionally distressed. What support can I receive?",
  );
  assert.ok(q2Json.citations.length >= 1 && q2Json.citations.length <= 3);
  assert.equal(q2Json.citations[0].sectionTitle, "Psychological Support");
  assert.deepEqual(
    q2Json.recommendations.map((r: any) => r.advisor_type),
    ["psychological"],
  );

  // Q3: Understand legal rights -> Legal only
  const q3Json = await runIsolatedQuery(
    "I want to understand my legal rights. Who can help me?",
  );
  assert.ok(q3Json.citations.length >= 1 && q3Json.citations.length <= 3);
  assert.equal(q3Json.citations[0].sectionTitle, "Legal Support");
  assert.deepEqual(
    q3Json.recommendations.map((r: any) => r.advisor_type),
    ["legal"],
  );

  // Q4: Need medical, psychological, and legal support -> Multiple advisors
  const q4Json = await runIsolatedQuery(
    "I need medical, psychological, and legal support.",
  );
  assert.ok(q4Json.citations.length >= 1 && q4Json.citations.length <= 3);
  const q4Recs = new Set(q4Json.recommendations.map((r: any) => r.advisor_type));
  assert.ok(q4Recs.has("medical"));
  assert.ok(q4Recs.has("psychological"));
  assert.ok(q4Recs.has("legal"));

  // Q5: Unrelated question -> 0 chunks retrieved, insufficient_documentation=true, no wrong advisors
  const q5Json = await runIsolatedQuery(
    "What is the weather forecast in Tokyo next week?",
  );
  assert.equal(q5Json.citations.length, 0);
  assert.equal(q5Json.insufficient_documentation, true);
  assert.equal(q5Json.recommendations.length, 0);

  // Q6: Vague/general help requests -> warm intake, NO insufficient_documentation, NO citations, NO premature advisor recommendations
  for (const vaguePrompt of [
    "Can I get help?",
    "I need help.",
    "Can you help me?",
    "I have a problem.",
  ]) {
    const vagueJson = await runIsolatedQuery(vaguePrompt);
    assert.equal(vagueJson.insufficient_documentation, false);
    assert.equal(vagueJson.needs_clarification, true);
    assert.equal(vagueJson.citations.length, 0);
    assert.equal(vagueJson.recommendations.length, 0);
    assert.match(vagueJson.assistant_message.text, /what kind of help/i);
    assert.match(vagueJson.assistant_message.text, /personal identifying information/i);
    assert.doesNotMatch(
      vagueJson.assistant_message.text,
      /Legal Advisor|Medical Advisor|Psychological Advisor|Limited verified documentation matched/i,
    );
  }

  // Q7: Multi-turn follow-up after vague opening -> retrieves verified docs and recommends appropriate advisor(s)
  const vagueTurn1 = await runIsolatedQuery("I need help.");
  assert.equal(vagueTurn1.insufficient_documentation, false);
  assert.equal(vagueTurn1.recommendations.length, 0);

  const followUpTurn2 = await runIsolatedQuery(
    "I have physical injuries after violence and feel anxious and scared.",
    vagueTurn1.rag_conversation_id,
  );
  assert.equal(followUpTurn2.insufficient_documentation, false);
  assert.ok(followUpTurn2.citations.length >= 1);
  const followUpTypes = new Set(
    followUpTurn2.recommendations.map((r: any) => r.advisor_type),
  );
  assert.ok(followUpTypes.has("medical"));
  assert.ok(followUpTypes.has("psychological"));
  assert.equal(followUpTypes.has("legal"), false);

  // Clean up test multi-section file
  const delMultiRes = await fetch(
    `${baseUrl}/api/admin/rag/documents/${uploadMultiJson.document._id}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${adminToken}` },
    },
  );
  assert.equal(delMultiRes.status, 200);
});
