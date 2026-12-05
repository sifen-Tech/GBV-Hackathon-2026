import axios from "axios";
import { API_ROOT } from "./apiConfig";
import { getAuthToken } from "../services/auth";
import type { Language } from "../types/session";

const API_BASE = API_ROOT;

const ragAxios = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

ragAxios.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export type RagAdvisorType = "legal" | "psychological" | "medical";
export type RagCategory =
  | "legal"
  | "psychological"
  | "medical"
  | "safety"
  | "general_support";
export type RagDocumentStatus = "processing" | "ready" | "failed";

export interface RagDocumentItem {
  _id: string;
  title: string;
  description: string;
  originalFileName: string;
  fileType: "pdf" | "docx" | "txt";
  mimeType: string;
  fileSizeBytes: number;
  language: Language;
  detectedLanguage: Language;
  languageSource: "manual" | "auto";
  category: RagCategory;
  detectedCategory: RagCategory;
  categorySource: "manual" | "auto";
  status: RagDocumentStatus;
  errorMessage?: string | null;
  approved: boolean;
  active: boolean;
  chunkCount: number;
  extractedCharCount: number;
  embeddingModel: string;
  uploadedByAdminId: string;
  uploadedByAdminName: string;
  uploadedByAdminEmail: string;
  lastProcessedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RagChunkPreview {
  _id: string;
  chunkIndex: number;
  sectionTitle?: string;
  topic?: string;
  content: string;
  language: Language;
  category: RagCategory;
  approved: boolean;
  active: boolean;
  charCount: number;
  tokenEstimate: number;
  embeddingModel: string;
  embeddingDimensions?: number;
  metadata?: {
    pageNumber?: number | null;
    pageEnd?: number | null;
    pageCount?: number | null;
    sectionTitle?: string;
    topic?: string;
    [key: string]: unknown;
  };
}

export interface RagDocumentsSummary {
  total: number;
  ready: number;
  failed: number;
  processing: number;
  retrievable: number;
  totalChunks: number;
}

export interface AdvisorAvailabilityInfo {
  advisor_type: RagAdvisorType;
  available_now: boolean;
  active_count: number;
  in_hours_count: number;
  status: "available" | "active_outside_hours" | "unavailable";
  sample_advisor_name: string | null;
  working_hours: { start: string; end: string } | null;
}

export interface LanguageVoiceCapability {
  language: Language;
  label: string;
  text_rag: boolean;
  cross_lingual_retrieval: boolean;
  stt_server_supported: boolean;
  stt_support_level:
    | "supported"
    | "best_effort_review_recommended"
    | "unsupported"
    | "unconfigured";
  stt_provider: string;
  stt_browser_web_speech_locale: string | null;
  stt_note: string;
  tts_server_supported: boolean;
  tts_note: string;
}

export interface RagCapabilitiesResponse {
  success: boolean;
  human_advisors_only: RagAdvisorType[];
  general_advisor_replaced_by_rag: boolean;
  advisor_availability: Record<RagAdvisorType, AdvisorAvailabilityInfo>;
  stt_provider: string;
  tts_provider: string;
  languages: LanguageVoiceCapability[];
}

export interface RagCitation {
  documentId: string;
  title: string;
  sectionTitle?: string;
  pageNumber?: number | null;
  category: RagCategory;
  language: Language;
  chunkIndex: number;
  score: number;
  excerpt: string;
}

export interface RagAdvisorRecommendation {
  advisor_type: RagAdvisorType;
  advisor_title: string;
  category: RagAdvisorType;
  confidence: number;
  reason: string;
  matched_needs: string[];
  availability: AdvisorAvailabilityInfo;
}

export interface RagMessageItem {
  message_id: string;
  sender: "user" | "assistant";
  input_mode: "text" | "voice";
  text: string;
  original_transcript?: string | null;
  detected_language?: Language | null;
  response_language?: Language | null;
  citations: RagCitation[];
  recommendations: Array<{
    advisor_type: RagAdvisorType;
    confidence: number;
    reason: string;
    matched_needs: string[];
  }>;
  needs_clarification: boolean;
  immediate_danger: boolean;
  insufficient_documentation: boolean;
  timestamp: string;
}

export interface RagConversationSummary {
  rag_conversation_id: string;
  preferred_language: Language;
  message_count: number;
  preview: string;
  createdAt: string;
  updatedAt: string;
}

export interface RagConversationData {
  rag_conversation_id: string;
  session_id: string;
  preferred_language: Language;
  auto_detect_language: boolean;
  messages: RagMessageItem[];
  handoffs: Array<{
    conversation_id: string;
    advisor_type: RagAdvisorType;
    consent_given: boolean;
    consent_scope: "none" | "summary" | "selected_messages";
    shared_summary: string;
    consented_at: string;
  }>;
}

export interface RagChatResponse {
  success: boolean;
  rag_conversation_id: string;
  detected_language: Language;
  language_confidence: number;
  response_language: Language;
  recommendation_header: string;
  user_message: RagMessageItem;
  assistant_message: RagMessageItem;
  citations: RagCitation[];
  recommendations: RagAdvisorRecommendation[];
  all_advisors: RagAdvisorRecommendation[];
  uncertain: boolean;
  needs_clarification: boolean;
  clarifying_question: string | null;
  immediate_danger: boolean;
  insufficient_documentation: boolean;
  partial_coverage?: boolean;
  conflicting_information?: boolean;
  identified_needs: string[];
  llm_provider: string;
}

export interface VoiceTranscriptionResponse {
  success: boolean;
  ok: boolean;
  transcriptionSupported: boolean;
  provider: string;
  supportLevel:
    | "supported"
    | "best_effort_review_recommended"
    | "unsupported"
    | "unconfigured";
  transcript: string;
  detectedLanguage: Language | null;
  needsReview: boolean;
  message: string;
}

function adminHeaders() {
  const adminToken = localStorage.getItem("adminToken") || getAuthToken();
  return adminToken ? { Authorization: `Bearer ${adminToken}` } : {};
}

function survivorHeaders(_sessionId?: string) {
  const headers: Record<string, string> = {};
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

// ============================================================================
// ADMIN RAG DOCUMENT APIs
// ============================================================================

export async function fetchRagDocuments(filters?: {
  status?: string;
  category?: string;
  language?: string;
  search?: string;
}): Promise<{ documents: RagDocumentItem[]; summary: RagDocumentsSummary }> {
  const params = new URLSearchParams();
  if (filters?.status) params.set("status", filters.status);
  if (filters?.category) params.set("category", filters.category);
  if (filters?.language) params.set("language", filters.language);
  if (filters?.search?.trim()) params.set("search", filters.search.trim());
  const qs = params.toString();

  const res = await ragAxios.get(
    `/admin/rag/documents${qs ? `?${qs}` : ""}`,
    { headers: adminHeaders() },
  );
  return {
    documents: res.data.documents || [],
    summary: res.data.summary,
  };
}

export async function fetchRagDocumentDetails(id: string): Promise<{
  document: RagDocumentItem;
  chunks: RagChunkPreview[];
}> {
  const res = await ragAxios.get(`/admin/rag/documents/${encodeURIComponent(id)}`, {
    headers: adminHeaders(),
  });
  return res.data;
}

export async function uploadRagDocument(formData: FormData): Promise<{
  success: boolean;
  message: string;
  document: RagDocumentItem;
}> {
  const res = await ragAxios.post("/admin/rag/documents", formData, {
    headers: {
      ...adminHeaders(),
      "Content-Type": "multipart/form-data",
    },
    validateStatus: (s) => s >= 200 && s < 500,
  });
  if (res.status >= 400 && !res.data?.document) {
    throw new Error(res.data?.message || "Upload failed");
  }
  return res.data;
}

export async function updateRagDocument(
  id: string,
  formData: FormData,
): Promise<{
  success: boolean;
  message: string;
  document: RagDocumentItem;
}> {
  const res = await ragAxios.put(
    `/admin/rag/documents/${encodeURIComponent(id)}`,
    formData,
    {
      headers: {
        ...adminHeaders(),
        "Content-Type": "multipart/form-data",
      },
      validateStatus: (s) => s >= 200 && s < 500,
    },
  );
  if (res.status >= 400 && !res.data?.document) {
    throw new Error(res.data?.message || "Update failed");
  }
  return res.data;
}

export async function toggleRagDocumentActive(
  id: string,
  active: boolean,
): Promise<RagDocumentItem> {
  const res = await ragAxios.patch(
    `/admin/rag/documents/${encodeURIComponent(id)}/active`,
    { active },
    { headers: adminHeaders() },
  );
  return res.data.document;
}

export async function toggleRagDocumentApproved(
  id: string,
  approved: boolean,
): Promise<RagDocumentItem> {
  const res = await ragAxios.patch(
    `/admin/rag/documents/${encodeURIComponent(id)}/approve`,
    { approved },
    { headers: adminHeaders() },
  );
  return res.data.document;
}

export async function reprocessRagDocument(id: string): Promise<{
  success: boolean;
  message: string;
  document: RagDocumentItem;
}> {
  const res = await ragAxios.post(
    `/admin/rag/documents/${encodeURIComponent(id)}/reprocess`,
    {},
    {
      headers: adminHeaders(),
      validateStatus: (s) => s >= 200 && s < 500,
    },
  );
  return res.data;
}

export async function deleteRagDocument(id: string): Promise<void> {
  await ragAxios.delete(`/admin/rag/documents/${encodeURIComponent(id)}`, {
    headers: adminHeaders(),
  });
}

export async function downloadRagDocumentFile(
  id: string,
  fileName: string,
): Promise<void> {
  const res = await ragAxios.get(
    `/admin/rag/documents/${encodeURIComponent(id)}/file`,
    {
      headers: adminHeaders(),
      responseType: "blob",
    },
  );
  const url = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ============================================================================
// USER RAG SUPPORT, VOICE STT, AND CONSENT HANDOFF APIs
// ============================================================================

export async function fetchRagCapabilities(): Promise<RagCapabilitiesResponse> {
  const res = await ragAxios.get<RagCapabilitiesResponse>("/rag/capabilities");
  return res.data;
}

export async function fetchRagConversations(
  sessionId?: string,
): Promise<RagConversationSummary[]> {
  const res = await ragAxios.get<{ conversations: RagConversationSummary[] }>(
    "/rag/conversations",
    {
      headers: survivorHeaders(sessionId),
    },
  );
  return res.data.conversations || [];
}

export async function fetchRagConversationById(
  ragConversationId: string,
  sessionId?: string,
): Promise<RagConversationData> {
  const res = await ragAxios.get<{ conversation: RagConversationData }>(
    `/rag/conversations/${encodeURIComponent(ragConversationId)}`,
    {
      headers: survivorHeaders(sessionId),
    },
  );
  return res.data.conversation;
}

export async function deleteRagMessage(
  ragConversationId: string,
  messageId: string,
  sessionId?: string,
): Promise<RagConversationData> {
  const res = await ragAxios.delete<{ conversation: RagConversationData }>(
    `/rag/conversations/${encodeURIComponent(ragConversationId)}/messages/${encodeURIComponent(messageId)}`,
    {
      headers: survivorHeaders(sessionId),
    },
  );
  return res.data.conversation;
}

export async function deleteRagConversation(
  ragConversationId: string,
  sessionId?: string,
): Promise<void> {
  await ragAxios.delete(
    `/rag/conversations/${encodeURIComponent(ragConversationId)}`,
    {
      headers: survivorHeaders(sessionId),
    },
  );
}

export async function fetchCurrentRagConversation(sessionId?: string): Promise<{
  conversation: RagConversationData | null;
  advisor_availability: Record<RagAdvisorType, AdvisorAvailabilityInfo>;
}> {
  const res = await ragAxios.get("/rag/conversations/current", {
    headers: survivorHeaders(sessionId),
  });
  return res.data;
}

export async function createNewRagConversation(params: {
  sessionId?: string;
  preferredLanguage: Language;
  autoDetectLanguage: boolean;
}): Promise<RagConversationData> {
  const res = await ragAxios.post(
    "/rag/conversations",
    {
      session_id: params.sessionId,
      preferred_language: params.preferredLanguage,
      auto_detect_language: params.autoDetectLanguage,
    },
    { headers: survivorHeaders(params.sessionId) },
  );
  return res.data.conversation;
}

export async function sendRagMessage(params: {
  sessionId?: string;
  ragConversationId?: string;
  message: string;
  preferredLanguage: Language | "auto";
  autoDetectLanguage: boolean;
  inputMode?: "text" | "voice";
  originalTranscript?: string | null;
}): Promise<RagChatResponse> {
  const res = await ragAxios.post<RagChatResponse>(
    "/rag/chat",
    {
      session_id: params.sessionId,
      rag_conversation_id: params.ragConversationId,
      message: params.message,
      preferred_language: params.preferredLanguage,
      auto_detect_language: params.autoDetectLanguage,
      input_mode: params.inputMode || "text",
      original_transcript: params.originalTranscript ?? null,
    },
    { headers: survivorHeaders(params.sessionId) },
  );
  return res.data;
}

export async function transcribeRagVoiceNote(params: {
  sessionId?: string;
  blob: Blob;
  mimeType: string;
  preferredLanguage: Language | "auto";
  signal?: AbortSignal;
}): Promise<VoiceTranscriptionResponse> {
  const formData = new FormData();
  const ext = params.mimeType.includes("wav")
    ? "wav"
    : params.mimeType.includes("mp4")
      ? "m4a"
      : params.mimeType.includes("ogg")
        ? "ogg"
        : params.mimeType.includes("mpeg")
          ? "mp3"
          : "webm";

  formData.append("audio", params.blob, `voice.${ext}`);
  formData.append("preferred_language", params.preferredLanguage);
  if (params.sessionId) {
    formData.append("session_id", params.sessionId);
  }

  const res = await ragAxios.post<VoiceTranscriptionResponse>(
    "/rag/voice/transcribe",
    formData,
    {
      headers: {
        ...survivorHeaders(params.sessionId),
        "Content-Type": "multipart/form-data",
      },
      signal: params.signal,
    },
  );
  return res.data;
}

export async function connectToAdvisorWithConsent(params: {
  sessionId?: string;
  ragConversationId: string;
  advisorType: RagAdvisorType;
  consentGiven: boolean;
  consentScope: "none" | "summary" | "selected_messages";
  sharedSummary?: string;
  selectedMessageIds?: string[];
  preferredLanguage: Language;
}) {
  const res = await ragAxios.post(
    `/rag/conversations/${encodeURIComponent(params.ragConversationId)}/connect`,
    {
      session_id: params.sessionId,
      advisor_type: params.advisorType,
      consent_given: params.consentGiven,
      consent_scope: params.consentScope,
      shared_summary: params.sharedSummary,
      selected_message_ids: params.selectedMessageIds,
      preferred_language: params.preferredLanguage,
    },
    { headers: survivorHeaders(params.sessionId) },
  );
  return res.data;
}
