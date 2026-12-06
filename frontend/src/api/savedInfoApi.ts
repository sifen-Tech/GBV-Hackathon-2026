import axios from "axios";
import { API_ROOT } from "./apiConfig";
import type { AdvisorType, Conversation } from "./conversationApi";
import { getSessionCsrfToken } from "./sessionApi";
import { getAuthToken } from "../services/auth";

const API_URL = `${API_ROOT}/saved-info`;

const apiClient = axios.create({
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

async function getCsrfHeadersIfNeeded(): Promise<Record<string, string>> {
  if (getAuthToken()) return {};
  return { "X-CSRF-Token": await getSessionCsrfToken() };
}

export interface SavedInformationItem {
  id: string;
  saved_info_id: string;
  user_id: string;
  source_conversation_id: string;
  source_advisor_id: string;
  source_advisor_type: AdvisorType;
  original_message_id: string | null;
  saved_content: string;
  suggestion_tags: string[];
  created_at: string;
  updated_at: string;
}

export interface SuggestedInformationItem {
  message_id: string;
  source_conversation_id: string;
  source_advisor_id: string;
  source_advisor_type: AdvisorType;
  sender: "user" | "advisor";
  suggested_text: string;
  timestamp: string;
  suggestion_tags: string[];
  category_labels: string[];
  reason: string;
  already_saved: boolean;
}

export interface SharedInformationHistoryItem {
  share_id: string;
  shared_by_user_id: string;
  recipient_conversation_id: string;
  recipient_advisor_id: string;
  recipient_advisor_type: AdvisorType;
  source_advisor_types: AdvisorType[];
  selected_information_ids: string[];
  shared_content: string;
  user_consent: boolean;
  shared_at: string;
}

export async function getSavedInformation(params?: {
  source_conversation_id?: string;
  source_advisor_type?: AdvisorType;
}): Promise<SavedInformationItem[]> {
  const response = await apiClient.get<{
    success: boolean;
    items: SavedInformationItem[];
  }>(API_URL, { params });
  return response.data.items || [];
}

export async function saveMessageInformation(payload: {
  source_conversation_id: string;
  original_message_id?: string | null;
  saved_content: string;
  suggestion_tags?: string[];
}): Promise<SavedInformationItem> {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.post<{
    success: boolean;
    item: SavedInformationItem;
  }>(API_URL, payload, { headers });
  return response.data.item;
}

export async function updateSavedInformation(
  savedInfoId: string,
  savedContent: string,
): Promise<SavedInformationItem> {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.patch<{
    success: boolean;
    item: SavedInformationItem;
  }>(
    `${API_URL}/${encodeURIComponent(savedInfoId)}`,
    { saved_content: savedContent },
    { headers },
  );
  return response.data.item;
}

export async function deleteSavedInformation(savedInfoId: string): Promise<void> {
  const headers = await getCsrfHeadersIfNeeded();
  await apiClient.delete(`${API_URL}/${encodeURIComponent(savedInfoId)}`, {
    headers,
  });
}

export async function getSuggestedInformation(params?: {
  target_advisor_type?: AdvisorType;
  source_conversation_id?: string;
  exclude_conversation_id?: string;
}): Promise<SuggestedInformationItem[]> {
  const response = await apiClient.get<{
    success: boolean;
    suggestions: SuggestedInformationItem[];
  }>(`${API_URL}/suggestions`, { params });
  return response.data.suggestions || [];
}

export async function getSharedInformationHistory(): Promise<
  SharedInformationHistoryItem[]
> {
  const response = await apiClient.get<{
    success: boolean;
    history: SharedInformationHistoryItem[];
  }>(`${API_URL}/shared-history`);
  return response.data.history || [];
}

export async function shareSavedInformation(payload: {
  recipient_conversation_id: string;
  selected_information_ids: string[];
  custom_edits?: Record<string, string>;
  user_consent: boolean;
}): Promise<{
  conversation: Conversation;
  shared_log: SharedInformationHistoryItem;
}> {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.post<{
    success: boolean;
    conversation: Conversation;
    shared_log: SharedInformationHistoryItem;
  }>(`${API_URL}/share`, payload, { headers });
  return {
    conversation: response.data.conversation,
    shared_log: response.data.shared_log,
  };
}
