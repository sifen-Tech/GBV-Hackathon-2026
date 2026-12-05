import axios from "axios";
import type { Language } from "../types/session";
import {
  clearAuthStorage,
  getAuthToken,
  type AccountRole,
} from "../services/auth";
import { disconnectSocket } from "../services/socket";

const API_BASE = "http://localhost:5000/api";

const authAxios = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

export type ConfidentialGender =
  | "female"
  | "male"
  | "non_binary"
  | "other"
  | "prefer_not_to_say";

export type SafeContactMethod =
  | "none"
  | "in_app_only"
  | "email"
  | "phone"
  | "sms";

export interface SafeContactPreferences {
  preferred_method: SafeContactMethod;
  safe_to_call: boolean;
  safe_to_leave_message: boolean;
  do_not_contact: boolean;
}

export interface ConfidentialProfileData {
  safelink_id: string;
  name: string;
  age: number | null;
  gender: ConfidentialGender;
  phone: string | null;
  phone_verified: boolean;
  email: string | null;
  email_verified: boolean;
  preferred_language: Language;
  safe_contact_preferences: SafeContactPreferences;
}

export interface SurvivorSessionInfo {
  safelink_id: string;
  account_type?: "anonymous" | "confidential";
  language: Language;
  created_at: string;
}

export interface RegisterAnonymousResponse {
  message: string;
  token: string;
  role: "survivor";
  recovery_code: string;
  session: SurvivorSessionInfo;
}

export interface RegisterConfidentialPayload {
  password: string;
  preferred_language: Language;
  name?: string;
  age?: number | null;
  gender?: ConfidentialGender;
  phone?: string | null;
  email?: string | null;
  safe_contact_preferences?: SafeContactPreferences;
}

export interface RegisterConfidentialResponse {
  message: string;
  token: string;
  role: "survivor";
  session: SurvivorSessionInfo;
  profile: ConfidentialProfileData;
}

export interface UnifiedLoginResponse {
  message: string;
  token: string;
  role: AccountRole;
  id: string;
  mustChangePassword?: boolean;
  session?: SurvivorSessionInfo;
  advisor?: Record<string, unknown>;
  admin?: Record<string, unknown>;
  reviewer?: Record<string, unknown>;
  organization?: Record<string, unknown>;
}

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function toFriendlyError(err: unknown, fallbackCode = "REQUEST_FAILED"): never {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status ?? 0;
    if (status === 429) {
      throw new ApiClientError(429, "RATE_LIMITED", "RATE_LIMITED");
    }
    if (status === 401) {
      throw new ApiClientError(401, "INVALID_CREDENTIALS", "INVALID_CREDENTIALS");
    }
    if (status === 409) {
      throw new ApiClientError(409, "CONFLICT", "CONFLICT");
    }
    if (status === 400) {
      throw new ApiClientError(400, "VALIDATION_ERROR", "VALIDATION_ERROR");
    }
    if (status === 0) {
      throw new ApiClientError(0, "NETWORK_ERROR", "NETWORK_ERROR");
    }
    throw new ApiClientError(status, fallbackCode, fallbackCode);
  }
  throw new ApiClientError(0, fallbackCode, fallbackCode);
}

function authHeader(token?: string) {
  const active = token || getAuthToken();
  return active ? { Authorization: `Bearer ${active}` } : {};
}

export async function registerAnonymousAccount(
  password: string,
  language: Language,
): Promise<RegisterAnonymousResponse> {
  try {
    const res = await authAxios.post<RegisterAnonymousResponse>(
      "/auth/register/anonymous",
      { password, language },
    );
    return res.data;
  } catch (err) {
    toFriendlyError(err, "REGISTER_FAILED");
  }
}

export async function registerConfidentialAccount(
  payload: RegisterConfidentialPayload,
): Promise<RegisterConfidentialResponse> {
  try {
    const res = await authAxios.post<RegisterConfidentialResponse>(
      "/auth/register/confidential",
      payload,
    );
    return res.data;
  } catch (err) {
    toFriendlyError(err, "REGISTER_FAILED");
  }
}

export async function loginUnified(
  id: string,
  password: string,
): Promise<UnifiedLoginResponse> {
  try {
    const res = await authAxios.post<UnifiedLoginResponse>("/auth/login", {
      id,
      password,
    });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "LOGIN_FAILED");
  }
}

export async function logoutUnified(): Promise<void> {
  const token = getAuthToken();
  try {
    await authAxios.post(
      "/auth/logout",
      {},
      { headers: authHeader(token) },
    );
  } catch {
    // Even if network fails, clear client state and disconnect socket.
  } finally {
    disconnectSocket();
    clearAuthStorage();
  }
}

export async function fetchCurrentAccount(): Promise<{
  id: string;
  role: AccountRole;
  mustChangePassword: boolean;
}> {
  try {
    const res = await authAxios.get("/auth/me", { headers: authHeader() });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "AUTH_CHECK_FAILED");
  }
}

export async function changeAccountPassword(
  newPassword: string,
  confirmPassword: string,
): Promise<{ message: string; token: string }> {
  try {
    const res = await authAxios.post(
      "/auth/change-password",
      { newPassword, confirmPassword },
      { headers: authHeader() },
    );
    return res.data;
  } catch (err) {
    toFriendlyError(err, "CHANGE_PASSWORD_FAILED");
  }
}

export async function getConfidentialProfile(): Promise<{
  account_type: "anonymous" | "confidential";
  profile: ConfidentialProfileData | null;
}> {
  try {
    const res = await authAxios.get("/auth/confidential/profile", {
      headers: authHeader(),
    });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "PROFILE_LOAD_FAILED");
  }
}

export async function updateConfidentialProfile(
  updates: Partial<{
    name: string;
    age: number | null;
    gender: ConfidentialGender;
    phone: string | null;
    email: string | null;
    preferred_language: Language;
    safe_contact_preferences: SafeContactPreferences;
  }>,
): Promise<{ profile: ConfidentialProfileData }> {
  try {
    const res = await authAxios.patch("/auth/confidential/profile", updates, {
      headers: authHeader(),
    });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "PROFILE_UPDATE_FAILED");
  }
}

export async function sendConfidentialVerification(
  channel: "email" | "phone",
  value?: string,
  token?: string,
): Promise<{ profile: ConfidentialProfileData }> {
  try {
    const res = await authAxios.post(
      "/auth/confidential/send-verification",
      { channel, ...(value ? { value } : {}) },
      { headers: authHeader(token) },
    );
    return res.data;
  } catch (err) {
    toFriendlyError(err, "VERIFICATION_SEND_FAILED");
  }
}

export async function verifyConfidentialContact(
  channel: "email" | "phone",
  code: string,
  token?: string,
): Promise<{ profile: ConfidentialProfileData }> {
  try {
    const res = await authAxios.post(
      "/auth/confidential/verify-contact",
      { channel, code },
      { headers: authHeader(token) },
    );
    return res.data;
  } catch (err) {
    toFriendlyError(err, "VERIFICATION_FAILED");
  }
}

export async function resetAnonymousAccount(
  id: string,
  recoveryCode: string,
  newPassword: string,
  confirmPassword: string,
): Promise<{ recovery_code: string }> {
  try {
    const res = await authAxios.post("/auth/forgot-password/anonymous", {
      id,
      recoveryCode,
      newPassword,
      confirmPassword,
    });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "RECOVERY_FAILED");
  }
}

export async function requestConfidentialPasswordReset(
  channel: "email" | "phone",
  identifier: string,
): Promise<void> {
  try {
    await authAxios.post("/auth/forgot-password/confidential/request", {
      channel,
      identifier,
    });
  } catch (err) {
    toFriendlyError(err, "RESET_REQUEST_FAILED");
  }
}

export async function verifyConfidentialResetCode(
  channel: "email" | "phone",
  identifier: string,
  code: string,
): Promise<{ resetToken: string }> {
  try {
    const res = await authAxios.post(
      "/auth/forgot-password/confidential/verify",
      { channel, identifier, code },
    );
    return res.data;
  } catch (err) {
    toFriendlyError(err, "OTP_VERIFY_FAILED");
  }
}

export async function completeConfidentialPasswordReset(
  channel: "email" | "phone",
  identifier: string,
  resetToken: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  try {
    await authAxios.post("/auth/forgot-password/confidential/reset", {
      channel,
      identifier,
      resetToken,
      newPassword,
      confirmPassword,
    });
  } catch (err) {
    toFriendlyError(err, "RESET_FAILED");
  }
}

export async function requestProfessionalPasswordReset(
  email: string,
): Promise<void> {
  try {
    await authAxios.post("/auth/forgot-password/professional/request", {
      email,
    });
  } catch (err) {
    toFriendlyError(err, "RESET_REQUEST_FAILED");
  }
}

export async function verifyProfessionalResetCode(
  email: string,
  otp: string,
): Promise<{ resetToken: string }> {
  try {
    const res = await authAxios.post(
      "/auth/forgot-password/professional/verify",
      { email, otp },
    );
    return res.data;
  } catch (err) {
    toFriendlyError(err, "OTP_VERIFY_FAILED");
  }
}

export async function completeProfessionalPasswordReset(
  email: string,
  resetToken: string,
  newPassword: string,
  confirmPassword: string,
): Promise<void> {
  try {
    await authAxios.post("/auth/forgot-password/professional/reset", {
      email,
      resetToken,
      newPassword,
      confirmPassword,
    });
  } catch (err) {
    toFriendlyError(err, "RESET_FAILED");
  }
}

export async function fetchReviewerDashboard(): Promise<{
  message: string;
  reviewer: {
    reviewer_id: string;
    name: string;
    email: string;
    active: boolean;
    mustChangePassword: boolean;
  };
}> {
  try {
    const res = await authAxios.get("/reviewer/dashboard", {
      headers: authHeader(),
    });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "REVIEWER_LOAD_FAILED");
  }
}

export async function createReviewerAccount(payload: {
  name: string;
  email: string;
  gender?: "male" | "female";
  phone_number?: string;
  location?: string;
  working_hours?: { start: string; end: string };
  active?: boolean;
}) {
  try {
    const res = await authAxios.post("/admin/reviewers", payload, {
      headers: authHeader(),
    });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "REVIEWER_CREATE_FAILED");
  }
}

export async function fetchAllReviewers() {
  try {
    const res = await authAxios.get("/admin/reviewers", {
      headers: authHeader(),
    });
    return res.data;
  } catch (err) {
    toFriendlyError(err, "REVIEWER_LIST_FAILED");
  }
}
