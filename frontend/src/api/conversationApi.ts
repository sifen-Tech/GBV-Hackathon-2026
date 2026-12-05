import axios from "axios";
import { getSessionCsrfToken } from "./sessionApi";
import { API_ROOT } from "./apiConfig";
import type { AudioMetadata } from "./voiceAudioApi";
import { getAuthToken } from "../services/auth";

const API_URL = `${API_ROOT}/conversations`;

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

export type Sender = "user" | "advisor";

export type AdvisorType = "medical" | "legal" | "psychological";

export type MessageType = "text" | "audio";

export interface Message {
  message_id: string;
  sender: Sender;
  type?: MessageType;
  text: string;
  audio?: AudioMetadata | null;
  timestamp: string;
  edited: boolean;
  deleted: boolean;
  deleted_at?: string | null;
  deleted_for_user?: boolean;
  deleted_for_advisor?: boolean;
  seen_at?: string | null;

  // ID of the message this message is replying to
  reply_to?: string | null;
}

export interface Recommendation {
  facility_id: string;
  facility_name: string;
  location: string;
  contact: string;
  notes: string;
}

export interface Conversation {
  conversation_id: string;
  session_id: string;
  advisor_id: string;
  advisor_type: AdvisorType;
  preferred_language?: "en" | "am" | "om" | "ti";
  urgent: boolean;
  hidden_for_user: boolean;
  hidden_for_advisor: boolean;
  blocked_by_advisor?: boolean;
  blocked_reason?: string;
  created_at: string;
  messages: Message[];
  recommendation: Recommendation | null;
  suggested_advisor_types: AdvisorType[];
  rag_handoff?: {
    rag_conversation_id: string;
    consent_given: boolean;
    consented_at: string;
    consent_scope: "none" | "summary" | "selected_messages";
    shared_summary?: string;
  } | null;
  shared_advisor_contexts?: Array<{
    share_id: string;
    source_advisor_types: AdvisorType[];
    selected_information_ids: string[];
    shared_content: string;
    user_consent: boolean;
    shared_at: string;
  }>;
}

interface ConversationResponse {
  conversation: Conversation;
}

interface ConversationsResponse {
  conversations: Conversation[];
}

interface RequestConversationResponse {
  conversation: Conversation;
}

// =========================
// REQUEST ADVISOR
// =========================

export const requestAdvisor = async (
  advisor_type: AdvisorType,
): Promise<Conversation> => {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.post<RequestConversationResponse>(
    `${API_URL}/request`,
    {
      advisor_type,
    },
    {
      withCredentials: true,
      headers,
    },
  );

  return response.data.conversation;
};

// =========================
// GET USER CONVERSATION
// =========================

export const getUserConversation = async (
  session_id: string,
): Promise<Conversation | null> => {
  try {
    const response = await apiClient.get<ConversationResponse>(
      `${API_URL}/session/${session_id}`,
      { withCredentials: true },
    );

    return response.data.conversation;
  } catch (error: unknown) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      return null;
    }

    throw error;
  }
};

// =========================
// GET ALL USER CONVERSATIONS
// =========================

export const getUserConversations = async (
  session_id: string,
): Promise<Conversation[]> => {
  const response = await apiClient.get<ConversationsResponse>(
    `${API_URL}/session/${session_id}/all`,
    { withCredentials: true },
  );

  return response.data.conversations;
};

// =========================
// GET CONVERSATION
// =========================

export const getConversation = async (
  conversationId: string,
): Promise<Conversation> => {
  const response = await apiClient.get<ConversationResponse>(
    `${API_URL}/${conversationId}`,
    { withCredentials: true },
  );

  return response.data.conversation;
};

// =========================
// SEND MESSAGE
// =========================

export const sendMessage = async (
  conversationId: string,
  text: string,
  urgent = false,
  replyTo?: string | null,
): Promise<Conversation> => {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.post<ConversationResponse>(
    `${API_URL}/${conversationId}/message`,
    {
      text,
      urgent,
      reply_to: replyTo ?? null,
    },
    {
      withCredentials: true,
      headers,
    },
  );

  return response.data.conversation;
};

// =========================
// EDIT MESSAGE
// =========================

export const editMessage = async (
  conversationId: string,
  messageId: string,
  text: string,
): Promise<Conversation> => {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.patch<ConversationResponse>(
    `${API_URL}/${conversationId}/message/${messageId}`,
    {
      text,
    },
    {
      withCredentials: true,
      headers,
    },
  );

  return response.data.conversation;
};

// =========================
// DELETE MESSAGE
// =========================

export const deleteMessage = async (
  conversationId: string,
  messageId: string,
  options?: {
    deleteType?: "me" | "everyone";
    sender?: Sender;
    sessionId?: string;
  },
): Promise<Conversation> => {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.delete<ConversationResponse>(
    `${API_URL}/${conversationId}/message/${messageId}`,
    {
      withCredentials: true,
      headers,
      data: {
        deleteType: options?.deleteType ?? "everyone",
        sender: options?.sender,
      },
    },
  );

  return response.data.conversation;
};

// =========================
// DELETE ENTIRE CONVERSATION
// =========================

export const deleteUserConversation = async (
  conversationId: string,
): Promise<void> => {
  await apiClient.delete(`${API_URL}/${encodeURIComponent(conversationId)}`);
};

// =========================
// CLEAR CONVERSATION
// =========================

export const clearConversationMessages = async (
  conversationId: string,
  options?: {
    deleteType?: "me" | "everyone";
    sender?: Sender;
    sessionId?: string;
  },
): Promise<Conversation> => {
  const response = await apiClient.delete<ConversationResponse>(
    `${API_URL}/${conversationId}/messages`,
    {
      data: {
        deleteType: options?.deleteType ?? "everyone",
        sender: options?.sender,
      },
    },
  );

  return response.data.conversation;
};

// =========================
// MARK CONVERSATION AS SEEN
// =========================

export const markConversationSeen = async (
  conversationId: string,
): Promise<Conversation> => {
  const headers = await getCsrfHeadersIfNeeded();
  const response = await apiClient.patch<ConversationResponse>(
    `${API_URL}/${conversationId}/seen`,
    {},
    {
      withCredentials: true,
      headers,
    },
  );

  return response.data.conversation;
};
