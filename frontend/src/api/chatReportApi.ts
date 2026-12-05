import axios from "axios";
import { API_ROOT } from "./apiConfig";
import { getSessionCsrfToken } from "./sessionApi";
import { getAuthToken } from "../services/auth";

export const CHAT_REPORT_CATEGORIES = [
  "Harassment",
  "Threats or intimidation",
  "Inappropriate messages",
  "Abusive language",
  "Discrimination",
  "Sexual harassment",
  "Sharing inappropriate content",
  "Misconduct",
  "Other",
] as const;

export type ChatReportCategory = (typeof CHAT_REPORT_CATEGORIES)[number];

export const CHAT_REPORT_STATUSES = [
  "pending",
  "under_review",
  "resolved",
  "dismissed",
] as const;

export type ChatReportStatus = (typeof CHAT_REPORT_STATUSES)[number];

export const CHAT_REPORT_ADMIN_ACTIONS = [
  "none",
  "warning_issued",
  "conversation_flagged",
  "user_blocked",
  "user_unblocked",
  "advisor_deactivated",
  "advisor_reactivated",
  "no_violation",
  "other",
] as const;

export type ChatReportAdminAction = (typeof CHAT_REPORT_ADMIN_ACTIONS)[number];

export interface ChatReportParticipant {
  id: string;
  role: "user" | "advisor";
  display_name: string;
  advisor_name: string | null;
  advisor_email: string | null;
  advisor_type: string | null;
  advisor_active: boolean | null;
  privacy_protected: boolean;
}

export interface ChatReportActionEntry {
  action_id: string;
  admin_id: string;
  action_type: "submitted" | "status_updated" | "note_added" | "admin_action";
  from_status: ChatReportStatus | null;
  to_status: ChatReportStatus;
  administrative_action: ChatReportAdminAction;
  note: string;
  created_at: string;
}

export interface ChatReportMessageSnapshot {
  message_id: string;
  sender: "user" | "advisor";
  type: "text" | "audio";
  text: string;
  timestamp: string;
}

export interface ChatReportItem {
  _id: string;
  report_id: string;
  reporter_id: string;
  reporter_role: "user" | "advisor";
  reporter: ChatReportParticipant;
  reported_user_id: string;
  reported_user_role: "user" | "advisor";
  reported_person: ChatReportParticipant;
  conversation_id: string;
  message_id: string | null;
  report_category: ChatReportCategory;
  report_description: string;
  evidence: {
    note: string;
    message_snapshots: ChatReportMessageSnapshot[];
  };
  status: ChatReportStatus;
  admin_notes: string;
  assigned_admin_id: string | null;
  blocked_by_advisor: boolean;
  administrative_action: ChatReportAdminAction;
  action_history: ChatReportActionEntry[];
  created_at: string;
  updated_at: string;
}

export interface ChatReportSummaryCounts {
  total: number;
  pending: number;
  under_review: number;
  resolved: number;
  dismissed: number;
  blocked?: number;
}

export interface ChatReportConversationMessage {
  message_id: string;
  sender: "user" | "advisor";
  type: "text" | "audio";
  text: string;
  timestamp: string;
  edited: boolean;
  deleted: boolean;
  is_reported_message: boolean;
}

export interface ChatReportConversationDetail {
  conversation_id: string;
  advisor_type: string;
  urgent: boolean;
  blocked_by_advisor?: boolean;
  blocked_reason?: string;
  created_at: string;
  messages: ChatReportConversationMessage[];
}

export interface ChatReportDetailResponse {
  success: boolean;
  report: ChatReportItem;
  conversation: ChatReportConversationDetail | null;
  reported_message: ChatReportConversationMessage | ChatReportMessageSnapshot | null;
}

const API_URL = `${API_ROOT}/chat-reports`;

const participantClient = axios.create({
  withCredentials: true,
});

function getParticipantToken(roleHint?: "user" | "advisor"): string {
  if (roleHint === "advisor") {
    return localStorage.getItem("advisor_token") || getAuthToken();
  }
  return getAuthToken();
}

function getAdminHeaders(): Record<string, string> {
  const token = localStorage.getItem("adminToken") || getAuthToken();
  if (!token) {
    throw new Error("Admin authentication is required.");
  }
  return { Authorization: `Bearer ${token}` };
}

export interface SubmitChatReportPayload {
  conversation_id: string;
  message_id?: string | null;
  report_category: ChatReportCategory;
  report_description: string;
  evidence_note?: string;
  block_user?: boolean;
  roleHint?: "user" | "advisor";
}

export async function submitChatReport(
  payload: SubmitChatReportPayload,
): Promise<{
  success: boolean;
  message: string;
  report: {
    _id: string;
    report_id: string;
    conversation_id: string;
    message_id: string | null;
    report_category: ChatReportCategory;
    blocked_by_advisor?: boolean;
    status: ChatReportStatus;
    created_at: string;
  };
}> {
  const { roleHint, ...body } = payload;
  const token = getParticipantToken(roleHint);
  const headers: Record<string, string> = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else {
    headers["X-CSRF-Token"] = await getSessionCsrfToken();
  }

  const response = await participantClient.post(API_URL, body, { headers });
  return response.data;
}

export async function getMyChatReports(
  roleHint?: "user" | "advisor",
): Promise<
  Array<{
    report_id: string;
    conversation_id: string;
    message_id: string | null;
    report_category: ChatReportCategory;
    status: ChatReportStatus;
    created_at: string;
    updated_at: string;
  }>
> {
  const token = getParticipantToken(roleHint);
  const headers: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : {};

  const response = await participantClient.get(`${API_URL}/my`, { headers });
  return response.data.reports || [];
}

export async function adminGetChatReports(params?: {
  status?: string;
  reporter_role?: string;
  category?: string;
  blocked?: string;
  search?: string;
}): Promise<{
  summary: ChatReportSummaryCounts;
  reports: ChatReportItem[];
}> {
  const response = await axios.get(`${API_URL}/admin`, {
    headers: getAdminHeaders(),
    params,
  });
  return {
    summary: response.data.summary,
    reports: response.data.reports || [],
  };
}

export async function adminGetChatReportDetail(
  reportId: string,
): Promise<ChatReportDetailResponse> {
  const response = await axios.get<ChatReportDetailResponse>(
    `${API_URL}/admin/${encodeURIComponent(reportId)}`,
    { headers: getAdminHeaders() },
  );
  return response.data;
}

export async function adminUpdateChatReport(
  reportId: string,
  payload: {
    status?: ChatReportStatus;
    admin_notes?: string;
    administrative_action?: ChatReportAdminAction;
    action_note?: string;
    assign_to_me?: boolean;
  },
): Promise<ChatReportItem> {
  const response = await axios.patch<{ success: boolean; report: ChatReportItem }>(
    `${API_URL}/admin/${encodeURIComponent(reportId)}`,
    payload,
    { headers: getAdminHeaders() },
  );
  return response.data.report;
}
