import axios from "axios";
import { API_ROOT } from "./apiConfig";
import { getAuthToken } from "../services/auth";
import type { AudioMetadata } from "./voiceAudioApi";

const API_BASE = API_ROOT;

const reportAxios = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

reportAxios.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export type IncidentCategory =
  | "physical_violence"
  | "sexual_violence"
  | "emotional_abuse"
  | "economic_abuse"
  | "gender_discrimination"
  | "something_else";

export type YesNoNotSure = "yes" | "no" | "not_sure";
export type ScreeningOutcome = "potential_gbv" | "not_within_scope" | "unclear";

export interface ScreeningAnswers {
  q1_category: IncidentCategory;
  q2_unwanted_or_harmful: YesNoNotSure;
  q3_force_or_power_abuse: YesNoNotSure;
  q4_gender_connected: YesNoNotSure;
  q5_safety_dignity_impact: YesNoNotSure;
  q6_brief_description?: string;
}

export interface ScreeningEvaluationResponse {
  success: boolean;
  answers: ScreeningAnswers;
  outcome: ScreeningOutcome;
  needs_human_review: boolean;
  can_continue: boolean;
}

export type ReportType = "urgent" | "normal";
export type ReportMethod = "urgent_form" | "form" | "chat" | "letter";
export type ReporterRole = "survivor" | "witness" | "on_behalf" | "other";
export type ReportStatus =
  | "Submitted"
  | "Received"
  | "Under Review"
  | "Additional Information Requested"
  | "Referred"
  | "Closed";

export type EvidenceCategory = "image" | "audio" | "video" | "document";

export interface ReportAttachment {
  attachment_id: string;
  display_name: string;
  mime_type: string;
  category: EvidenceCategory;
  size_bytes: number;
  exif_stripped: boolean;
  uploaded_at: string;
}

export interface ReportStatusHistoryItem {
  status: ReportStatus;
  changed_by_role: "survivor" | "reviewer" | "system";
  changed_by_id: string;
  note?: string;
  changed_at: string;
}

export interface InternalReviewerAction {
  action_id: string;
  reviewer_id: string;
  note: string;
  created_at: string;
}

export type ReportMessageKind =
  | "message"
  | "clarification_request"
  | "guidance"
  | "next_action";

export interface ReportMessage {
  message_id: string;
  sender: "user" | "reviewer";
  type: "text" | "audio";
  message_kind: ReportMessageKind;
  text: string;
  audio?: AudioMetadata | null;
  timestamp: string;
  deleted?: boolean;
  seen_at?: string | null;
  reply_to?: string | null;
}

export interface ReportConversation {
  report_id: string;
  reference_number: string;
  safelink_id: string;
  assigned_reviewer_id: string | null;
  messages: ReportMessage[];
}

export interface ReportSummary {
  report_id: string;
  reference_number: string;
  safelink_id?: string;
  type: ReportType;
  method: ReportMethod;
  reporter_role: ReporterRole;
  reporter_role_other?: string;
  status: ReportStatus;
  urgent: boolean;
  needs_human_review: boolean;
  submitted_at: string;
  claimed_at?: string | null;
  unread_for_user?: number;
  last_reviewer_update_at?: string | null;
  last_user_reply_at?: string | null;
}

export interface UrgentGpsLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: string | number;
}

export interface ReportDetail extends ReportSummary {
  safelink_id: string;
  assigned_reviewer_id?: string | null;
  gps_location?: {
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: string;
  } | null;
  gps_location_shared?: boolean;
  screening?: {
    answers: ScreeningAnswers;
    outcome: Exclude<ScreeningOutcome, "not_within_scope">;
    evaluated_at: string;
  } | null;
  content: {
    short_message?: string;
    location_text?: string;
    preferred_safe_contact?: string;
    what_happened?: string;
    where?: string;
    when_text?: string;
    when_type?: "exact" | "approximate";
    who_involved?: string;
    additional_details?: string;
    letter_title?: string;
    letter_body?: string;
    chat_summary?: string;
  };
  attachments: ReportAttachment[];
  referral_info?: {
    service_name: string;
    notes: string;
    referred_at: string;
  } | null;
  status_history: ReportStatusHistoryItem[];
  internal_actions?: InternalReviewerAction[];
}

export interface ReportDraft {
  draft_id: string;
  safelink_id: string;
  method: "chat" | "letter";
  reporter_role: ReporterRole;
  reporter_role_other?: string;
  screening?: {
    answers: ScreeningAnswers;
    outcome: Exclude<ScreeningOutcome, "not_within_scope">;
    evaluated_at: string;
  } | null;
  letter_title: string;
  letter_body: string;
  chat_messages: Array<{
    message_id: string;
    sender: "user";
    type: "text" | "audio";
    text: string;
    audio?: AudioMetadata | null;
    timestamp: string;
  }>;
  attachments: ReportAttachment[];
  updated_at: string;
}

export interface EmergencyContactItem {
  contact_id: string;
  label_key: string;
  name: string;
  number: string;
  availability: string;
  notes?: string;
}

export interface ReportAuditEntry {
  audit_id: string;
  report_id: string;
  reference_number: string;
  actor_id: string;
  actor_role: "survivor" | "reviewer" | "system";
  action: string;
  metadata?: Record<string, string>;
  created_at: string;
}

export interface EmergencyAssistanceRequestItem {
  request_id: string;
  contact_id: string;
  sector_name: string;
  sector_key: string;
  message?: string;
  location_text?: string;
  preferred_safe_contact?: string;
  safelink_id?: string | null;
  account_type?: "anonymous" | "confidential" | null;
  status: "pending" | "acknowledged" | "dispatched" | "resolved";
  admin_notes?: string;
  handled_by_admin_id?: string | null;
  handled_at?: string | null;
  created_at: string;
}

export async function fetchEmergencyContacts(): Promise<EmergencyContactItem[]> {
  const res = await reportAxios.get<{ contacts: EmergencyContactItem[] }>(
    "/reports/emergency-contacts",
  );
  return res.data.contacts || [];
}

export async function submitEmergencyAssistanceRequest(payload: {
  contact_id: string;
  message: string;
  location_text?: string;
  preferred_safe_contact?: string;
}): Promise<{
  message: string;
  request: EmergencyAssistanceRequestItem;
}> {
  const res = await reportAxios.post<{
    success: boolean;
    message: string;
    request: EmergencyAssistanceRequestItem;
  }>("/reports/emergency-assistance", payload);
  return {
    message: res.data.message,
    request: res.data.request,
  };
}

function getAdminHeaders(): Record<string, string> {
  const token = localStorage.getItem("adminToken") || getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function adminFetchEmergencyContacts(): Promise<
  Array<EmergencyContactItem & { active?: boolean; sort_order?: number }>
> {
  const res = await axios.get<{
    contacts: Array<EmergencyContactItem & { active?: boolean; sort_order?: number }>;
  }>(`${API_BASE}/admin/emergency-contacts`, {
    withCredentials: true,
    headers: getAdminHeaders(),
  });
  return res.data.contacts || [];
}

export async function adminSaveEmergencyContact(
  contactId: string,
  payload: {
    name: string;
    number: string;
    availability?: string;
    notes?: string;
    label_key?: string;
    active?: boolean;
  },
): Promise<EmergencyContactItem & { active?: boolean }> {
  const res = await axios.put<{ contact: EmergencyContactItem & { active?: boolean } }>(
    `${API_BASE}/admin/emergency-contacts/${encodeURIComponent(contactId)}`,
    payload,
    {
      withCredentials: true,
      headers: getAdminHeaders(),
    },
  );
  return res.data.contact;
}

export async function adminFetchEmergencyRequests(): Promise<
  EmergencyAssistanceRequestItem[]
> {
  const res = await axios.get<{ requests: EmergencyAssistanceRequestItem[] }>(
    `${API_BASE}/admin/emergency-requests`,
    {
      withCredentials: true,
      headers: getAdminHeaders(),
    },
  );
  return res.data.requests || [];
}

export async function adminUpdateEmergencyRequestStatus(
  requestId: string,
  payload: {
    status: "pending" | "acknowledged" | "dispatched" | "resolved";
    admin_notes?: string;
  },
): Promise<EmergencyAssistanceRequestItem> {
  const res = await axios.patch<{ request: EmergencyAssistanceRequestItem }>(
    `${API_BASE}/admin/emergency-requests/${encodeURIComponent(requestId)}`,
    payload,
    {
      withCredentials: true,
      headers: getAdminHeaders(),
    },
  );
  return res.data.request;
}

export async function evaluateScreening(
  answers: ScreeningAnswers,
): Promise<ScreeningEvaluationResponse> {
  const res = await reportAxios.post<ScreeningEvaluationResponse>(
    "/reports/screening/evaluate",
    answers,
  );
  return res.data;
}

export async function fetchMyDrafts(): Promise<ReportDraft[]> {
  const res = await reportAxios.get<{ drafts: ReportDraft[] }>("/reports/drafts");
  return res.data.drafts || [];
}

export async function saveReportDraft(
  method: "chat" | "letter",
  payload: {
    reporter_role?: ReporterRole;
    reporter_role_other?: string;
    screening_answers?: ScreeningAnswers;
    letter_title?: string;
    letter_body?: string;
  },
): Promise<ReportDraft> {
  const res = await reportAxios.put<{ draft: ReportDraft }>(
    `/reports/drafts/${method}`,
    payload,
  );
  return res.data.draft;
}

export async function deleteReportDraft(draftId: string): Promise<void> {
  await reportAxios.delete(`/reports/drafts/${encodeURIComponent(draftId)}`);
}

export async function addDraftChatMessage(
  draftId: string,
  text: string,
): Promise<ReportDraft> {
  const res = await reportAxios.post<{ draft: ReportDraft }>(
    `/reports/drafts/${encodeURIComponent(draftId)}/messages`,
    { text },
  );
  return res.data.draft;
}

export async function deleteDraftChatMessage(
  draftId: string,
  messageId: string,
): Promise<ReportDraft> {
  const res = await reportAxios.delete<{ draft: ReportDraft }>(
    `/reports/drafts/${encodeURIComponent(draftId)}/messages/${encodeURIComponent(messageId)}`,
  );
  return res.data.draft;
}

export async function uploadDraftAttachment(
  draftId: string,
  file: File,
): Promise<ReportDraft> {
  const form = new FormData();
  form.append("file", file);
  const res = await reportAxios.post<{ draft: ReportDraft }>(
    `/reports/drafts/${encodeURIComponent(draftId)}/attachments`,
    form,
  );
  return res.data.draft;
}

export async function deleteDraftAttachment(
  draftId: string,
  attachmentId: string,
): Promise<ReportDraft> {
  const res = await reportAxios.delete<{ draft: ReportDraft }>(
    `/reports/drafts/${encodeURIComponent(draftId)}/attachments/${encodeURIComponent(attachmentId)}`,
  );
  return res.data.draft;
}

export async function fetchDraftAttachmentUrl(
  draftId: string,
  attachmentId: string,
): Promise<{ url: string; mime_type: string; expires_at: string }> {
  const res = await reportAxios.get(
    `/reports/drafts/${encodeURIComponent(draftId)}/attachments/${encodeURIComponent(attachmentId)}/url`,
  );
  return res.data;
}

export async function submitUrgentReport(payload: {
  short_message: string;
  location_text?: string;
  preferred_safe_contact?: string;
  reporter_role?: ReporterRole;
  reporter_role_other?: string;
  gps_location?: {
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
  };
}): Promise<ReportDetail> {
  const res = await reportAxios.post<{ report: ReportDetail }>("/reports/submit", {
    type: "urgent",
    method: "urgent_form",
    ...payload,
  });
  return res.data.report;
}

export async function submitFormReport(payload: {
  screening_answers: ScreeningAnswers;
  reporter_role: ReporterRole;
  reporter_role_other?: string;
  what_happened: string;
  where?: string;
  when_text?: string;
  when_type?: "exact" | "approximate";
  who_involved?: string;
  additional_details?: string;
  files?: File[];
}): Promise<ReportDetail> {
  const form = new FormData();
  form.append("type", "normal");
  form.append("method", "form");
  form.append("screening_answers", JSON.stringify(payload.screening_answers));
  form.append("reporter_role", payload.reporter_role);
  if (payload.reporter_role_other) {
    form.append("reporter_role_other", payload.reporter_role_other);
  }
  form.append("what_happened", payload.what_happened);
  if (payload.where) form.append("where", payload.where);
  if (payload.when_text) form.append("when_text", payload.when_text);
  if (payload.when_type) form.append("when_type", payload.when_type);
  if (payload.who_involved) form.append("who_involved", payload.who_involved);
  if (payload.additional_details) {
    form.append("additional_details", payload.additional_details);
  }
  for (const file of payload.files ?? []) {
    form.append("attachments", file);
  }

  const res = await reportAxios.post<{ report: ReportDetail }>(
    "/reports/submit",
    form,
  );
  return res.data.report;
}

export async function submitDraftReport(payload: {
  method: "chat" | "letter";
  draft_id: string;
  screening_answers: ScreeningAnswers;
  reporter_role: ReporterRole;
  reporter_role_other?: string;
  letter_title?: string;
  letter_body?: string;
}): Promise<ReportDetail> {
  const res = await reportAxios.post<{ report: ReportDetail }>("/reports/submit", {
    type: "normal",
    confirmed: true,
    ...payload,
  });
  return res.data.report;
}

export async function fetchMyReports(): Promise<ReportSummary[]> {
  const res = await reportAxios.get<{ reports: ReportSummary[] }>("/reports/my");
  return res.data.reports || [];
}

export async function fetchMyReportDetail(reportId: string): Promise<{
  report: ReportDetail;
  conversation: ReportConversation | null;
}> {
  const res = await reportAxios.get(
    `/reports/my/${encodeURIComponent(reportId)}`,
  );
  return res.data;
}

export async function sendSurvivorReportMessage(
  reportId: string,
  text: string,
  replyTo?: string | null,
): Promise<{
  message: ReportMessage;
  report: ReportDetail;
  conversation: ReportConversation;
}> {
  const res = await reportAxios.post(
    `/reports/my/${encodeURIComponent(reportId)}/messages`,
    { text, reply_to: replyTo ?? null },
  );
  return res.data;
}

export async function markSurvivorReportSeen(reportId: string): Promise<void> {
  await reportAxios.patch(`/reports/my/${encodeURIComponent(reportId)}/seen`);
}

export async function fetchSurvivorNotifications(): Promise<{
  unread_count: number;
  notifications_muted?: boolean;
  notifications: Array<{
    notification_id: string;
    type: string;
    read: boolean;
    created_at: string;
  }>;
}> {
  const res = await reportAxios.get("/reports/notifications");
  return res.data;
}

export async function markAllSurvivorNotificationsRead(): Promise<void> {
  await reportAxios.patch("/reports/notifications/read-all");
}

export async function updateSurvivorNotificationPreferences(
  notificationsMuted: boolean,
): Promise<{ notifications_muted: boolean }> {
  const res = await reportAxios.patch<{
    success: boolean;
    notifications_muted: boolean;
  }>("/reports/notifications/preferences", {
    notifications_muted: notificationsMuted,
  });
  return { notifications_muted: Boolean(res.data.notifications_muted) };
}

export async function fetchReportAttachmentUrl(
  reportId: string,
  attachmentId: string,
): Promise<{
  url: string;
  mime_type: string;
  category: EvidenceCategory;
  expires_at: string;
}> {
  const res = await reportAxios.get(
    `/reports/${encodeURIComponent(reportId)}/attachments/${encodeURIComponent(attachmentId)}/url`,
  );
  return res.data;
}

// ============================================================================
// REVIEWER API
// ============================================================================

export async function fetchReviewerQueue(): Promise<ReportSummary[]> {
  const res = await reportAxios.get<{ queue: ReportSummary[] }>(
    "/reviewer/reports/queue",
  );
  return res.data.queue || [];
}

export async function fetchReviewerAssignedReports(): Promise<ReportSummary[]> {
  const res = await reportAxios.get<{ reports: ReportSummary[] }>(
    "/reviewer/reports/assigned",
  );
  return res.data.reports || [];
}

export async function claimReviewerReport(
  reportId: string,
): Promise<ReportDetail> {
  const res = await reportAxios.post<{ report: ReportDetail }>(
    `/reviewer/reports/${encodeURIComponent(reportId)}/claim`,
  );
  return res.data.report;
}

export async function fetchReviewerReportDetail(reportId: string): Promise<{
  report: ReportDetail;
  conversation: ReportConversation | null;
  audit_logs: ReportAuditEntry[];
}> {
  const res = await reportAxios.get(
    `/reviewer/reports/${encodeURIComponent(reportId)}`,
  );
  return res.data;
}

export async function updateReviewerReportStatus(
  reportId: string,
  payload: {
    status: Exclude<ReportStatus, "Submitted">;
    note?: string;
    referral_service_name?: string;
    referral_notes?: string;
  },
): Promise<ReportDetail> {
  const res = await reportAxios.patch<{ report: ReportDetail }>(
    `/reviewer/reports/${encodeURIComponent(reportId)}/status`,
    payload,
  );
  return res.data.report;
}

export async function sendReviewerReportMessage(
  reportId: string,
  payload: {
    text: string;
    message_kind: ReportMessageKind;
    reply_to?: string | null;
  },
): Promise<{
  message: ReportMessage;
  report: ReportDetail;
  conversation: ReportConversation;
}> {
  const res = await reportAxios.post(
    `/reviewer/reports/${encodeURIComponent(reportId)}/messages`,
    payload,
  );
  return res.data;
}

export async function recordReviewerAction(
  reportId: string,
  note: string,
): Promise<ReportDetail> {
  const res = await reportAxios.post<{ report: ReportDetail }>(
    `/reviewer/reports/${encodeURIComponent(reportId)}/actions`,
    { note },
  );
  return res.data.report;
}
