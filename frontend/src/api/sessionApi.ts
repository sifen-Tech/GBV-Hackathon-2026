import axios from "axios";
import type {
  CreateSessionResponse,
  GetSessionResponse,
  Language,
  LoginSessionResponse,
  SessionMessageResponse,
} from "../types/session";
import { API_BASE_URL } from "./apiConfig";

let csrfToken: string | null = null;

const sessionRequestConfig = {
  withCredentials: true,
};

export async function getSessionCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;

  const response = await axios.get<{ csrfToken: string }>(
    `${API_BASE_URL}/session/csrf`,
    sessionRequestConfig,
  );
  csrfToken = response.data.csrfToken;
  return csrfToken;
}

export const clearSessionCsrfToken = (): void => {
  csrfToken = null;
};

export const createSession = async (
  language: Language,
  consentAccepted: boolean,
  password?: string,
): Promise<CreateSessionResponse> => {
  const response = await axios.post<CreateSessionResponse>(
    `${API_BASE_URL}/session/create`,
    {
      language,
      consentAccepted,
      ...(password ? { password } : {}),
    },
    sessionRequestConfig,
  );

  csrfToken = response.data.csrfToken;
  return response.data;
};

export const loginSession = async (
  safelinkId: string,
  password?: string,
): Promise<LoginSessionResponse> => {
  const response = await axios.post<LoginSessionResponse>(
    `${API_BASE_URL}/session/login`,
    {
      safelink_id: safelinkId,
      ...(password ? { password } : {}),
    },
    sessionRequestConfig,
  );

  csrfToken = response.data.csrfToken;
  return response.data;
};

export const getSession = async (
  safelinkId: string,
): Promise<GetSessionResponse> => {
  const response = await axios.get<GetSessionResponse>(
    `${API_BASE_URL}/session/${safelinkId}`,
    sessionRequestConfig,
  );

  return response.data;
};

export const logoutSession = async (): Promise<SessionMessageResponse> => {
  const token = await getSessionCsrfToken();
  const response = await axios.post<SessionMessageResponse>(
    `${API_BASE_URL}/session/logout`,
    {},
    {
      ...sessionRequestConfig,
      headers: { "X-CSRF-Token": token },
    },
  );
  clearSessionCsrfToken();
  return response.data;
};

export const revokeSession = async (): Promise<SessionMessageResponse> => {
  const token = await getSessionCsrfToken();
  const response = await axios.delete<SessionMessageResponse>(
    `${API_BASE_URL}/session/me`,
    {
      ...sessionRequestConfig,
      headers: { "X-CSRF-Token": token },
    },
  );
  clearSessionCsrfToken();
  return response.data;
};
