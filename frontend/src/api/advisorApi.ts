import type { AdvisorType, Conversation } from "../types/advisor";
import { getSessionCsrfToken } from "./sessionApi";
import { API_ROOT } from "./apiConfig";
import { getAuthToken } from "../services/auth";

const API_URL = API_ROOT;

function authFetch(url: string, init: RequestInit = {}) {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string>) || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  return fetch(url, {
    ...init,
    credentials: "include",
    headers,
  });
}

async function userCsrfHeaders(): Promise<Record<string, string>> {
  if (getAuthToken()) return {};
  return { "X-CSRF-Token": await getSessionCsrfToken() };
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || body.message || "Request failed.");
  }
  return res.json();
}

export interface PublicAdvisorItem {
  advisor_id: string;
  name: string;
  type: AdvisorType;
  location: string;
  working_hours: { start: string; end: string } | null;
  available_now: boolean;
}

export interface AdvisorTypeSummary {
  advisor_type: AdvisorType;
  available_now: boolean;
  active_count: number;
  in_hours_count: number;
  status: "available" | "active_outside_hours" | "unavailable";
  sample_advisor_name: string | null;
  working_hours: { start: string; end: string } | null;
}

export async function getAvailableAdvisors(): Promise<{
  summary: Record<AdvisorType, AdvisorTypeSummary>;
  advisors: PublicAdvisorItem[];
}> {
  const result = await fetch(`${API_URL}/advisors/available`, {
    credentials: "include",
  });
  return handle<{
    summary: Record<AdvisorType, AdvisorTypeSummary>;
    advisors: PublicAdvisorItem[];
  }>(result);
}

export async function requestAdvisor(
  _sessionId: string,
  advisorType: AdvisorType,
): Promise<Conversation> {
  const csrfHeaders = await userCsrfHeaders();
  const result = await authFetch(`${API_URL}/advisor/request`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...csrfHeaders,
    },
    body: JSON.stringify({ advisor_type: advisorType }),
  });
  return handle<Conversation>(result);
}

export async function getConversation(id: string): Promise<Conversation> {
  const result = await authFetch(
    `${API_URL}/conversations/${encodeURIComponent(id)}`,
  );
  const body = await handle<{ conversation: Conversation }>(result);
  return body.conversation;
}

export async function getConversationsForSession(
  sessionId: string,
): Promise<Conversation[]> {
  const result = await authFetch(
    `${API_URL}/advisor/conversations?session_id=${encodeURIComponent(sessionId)}`,
  );
  return handle<Conversation[]>(result);
}

export async function sendMessage(
  conversationId: string,
  _sender: "user" | "advisor",
  text: string,
  urgent?: boolean,
): Promise<Conversation> {
  const csrfHeaders = await userCsrfHeaders();
  const result = await authFetch(
    `${API_URL}/conversations/${encodeURIComponent(conversationId)}/message`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...csrfHeaders,
      },
      body: JSON.stringify({ text, urgent }),
    },
  );
  const body = await handle<{ conversation: Conversation }>(result);
  return body.conversation;
}

export async function editMessage(
  conversationId: string,
  index: number,
  text: string,
): Promise<Conversation> {
  const result = await authFetch(
    `${API_URL}/advisor/conversation/${encodeURIComponent(conversationId)}/message/${index}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
    },
  );
  return handle<Conversation>(result);
}

export async function clearConversation(
  conversationId: string,
): Promise<Conversation> {
  const result = await authFetch(
    `${API_URL}/advisor/conversation/${encodeURIComponent(conversationId)}/clear`,
    {
      method: "POST",
    },
  );
  return handle<Conversation>(result);
}

export async function deleteConversation(
  conversationId: string,
): Promise<{ status: string }> {
  const result = await authFetch(
    `${API_URL}/advisor/conversation/${encodeURIComponent(conversationId)}`,
    {
      method: "DELETE",
    },
  );
  return handle<{ status: string }>(result);
}
