import type { Language } from "../types/session";

export type AccountRole =
  | "survivor"
  | "advisor"
  | "admin"
  | "reviewer"
  | "organization";

const TOKEN_KEY = "safelink_auth_token";
const ROLE_KEY = "safelink_auth_role";
const ID_KEY = "safelink_auth_id";
const MUST_CHANGE_KEY = "safelink_must_change_password";
const LANG_KEY = "safelink_language";

export interface StoredAuthPayload {
  token: string;
  role: AccountRole;
  id: string;
  mustChangePassword?: boolean;
  session?: {
    safelink_id: string;
    account_type?: "anonymous" | "confidential";
    language: Language;
    created_at: string;
  };
  advisor?: Record<string, unknown>;
  admin?: Record<string, unknown>;
  reviewer?: Record<string, unknown>;
  organization?: Record<string, unknown>;
}

export function isTokenExpired(token: string): boolean {
  try {
    const parts = token.trim().split(".");
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === "number" && payload.exp * 1000 <= Date.now();
  } catch {
    return false;
  }
}

export function getAuthToken(): string {
  return (
    localStorage.getItem(TOKEN_KEY) ||
    localStorage.getItem("advisor_token") ||
    localStorage.getItem("adminToken") ||
    localStorage.getItem("reviewer_token") ||
    localStorage.getItem("org_token") ||
    ""
  );
}

export function getAuthRole(): AccountRole | null {
  const role = localStorage.getItem(ROLE_KEY);
  if (
    role === "survivor" ||
    role === "advisor" ||
    role === "admin" ||
    role === "reviewer" ||
    role === "organization"
  ) {
    return role;
  }
  if (localStorage.getItem("adminToken")) return "admin";
  if (localStorage.getItem("advisor_token")) return "advisor";
  if (localStorage.getItem("reviewer_token")) return "reviewer";
  if (localStorage.getItem("org_token")) return "organization";
  try {
    const saved = localStorage.getItem("safelink_session");
    if (saved && JSON.parse(saved)?.safelink_id) return "survivor";
  } catch {
    // ignore
  }
  return null;
}

export function getAuthId(): string {
  const direct = localStorage.getItem(ID_KEY);
  if (direct) return direct;
  try {
    const saved = localStorage.getItem("safelink_session");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed?.safelink_id) return parsed.safelink_id;
    }
  } catch {
    // ignore
  }
  try {
    const adv = localStorage.getItem("advisor_profile");
    if (adv) {
      const parsed = JSON.parse(adv);
      if (parsed?.advisor_id) return parsed.advisor_id;
    }
  } catch {
    // ignore
  }
  return localStorage.getItem("adminId") || "";
}

export function getMustChangePassword(): boolean {
  return localStorage.getItem(MUST_CHANGE_KEY) === "true";
}

export function setMustChangePassword(flag: boolean): void {
  localStorage.setItem(MUST_CHANGE_KEY, flag ? "true" : "false");
}

export function saveAuthSession(payload: StoredAuthPayload): void {
  // Clear any prior role's credentials first so sessions never bleed across roles.
  clearAuthStorage();

  localStorage.setItem(TOKEN_KEY, payload.token);
  localStorage.setItem(ROLE_KEY, payload.role);
  localStorage.setItem(ID_KEY, payload.id);
  localStorage.setItem(
    MUST_CHANGE_KEY,
    payload.mustChangePassword ? "true" : "false",
  );

  if (payload.role === "survivor" && payload.session) {
    localStorage.setItem(LANG_KEY, payload.session.language);
    localStorage.setItem("safelink_session", JSON.stringify(payload.session));
  } else if (payload.role === "advisor") {
    localStorage.setItem("advisor_token", payload.token);
    if (payload.advisor) {
      localStorage.setItem("advisor_profile", JSON.stringify(payload.advisor));
    }
  } else if (payload.role === "admin") {
    localStorage.setItem("adminToken", payload.token);
    localStorage.setItem("adminId", payload.id);
    if (payload.admin) {
      localStorage.setItem("admin_profile", JSON.stringify(payload.admin));
    }
  } else if (payload.role === "reviewer") {
    localStorage.setItem("reviewer_token", payload.token);
    if (payload.reviewer) {
      localStorage.setItem("reviewer_profile", JSON.stringify(payload.reviewer));
    }
  } else if (payload.role === "organization") {
    localStorage.setItem("org_token", payload.token);
    if (payload.organization) {
      localStorage.setItem("org_profile", JSON.stringify(payload.organization));
    }
  }
}

export function clearAuthStorage(): void {
  const keysToRemove: string[] = [
    TOKEN_KEY,
    ROLE_KEY,
    ID_KEY,
    MUST_CHANGE_KEY,
    "safelink_session",
    "safelink_selected_advisor",
    "advisor_token",
    "advisor_profile",
    "advisorToken",
    "advisor",
    "adminToken",
    "adminId",
    "admin_profile",
    "reviewer_token",
    "reviewer_profile",
    "org_token",
    "org_profile",
  ];

  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (
      k &&
      (k.startsWith("safelink_selected_advisor_") ||
        k.startsWith("safelink_voice_notice_"))
    ) {
      keysToRemove.push(k);
    }
  }

  for (const key of keysToRemove) {
    localStorage.removeItem(key);
  }

  sessionStorage.removeItem("advisorResetEmail");
  sessionStorage.removeItem("advisorResetToken");
}

export function getDashboardPathForRole(
  role: AccountRole,
  mustChangePassword = false,
): string {
  if (role === "survivor") {
    return "/user/dashboard";
  }
  if (role === "advisor") {
    return mustChangePassword ? "/advisor/profile" : "/advisor/dashboard";
  }
  if (role === "admin") {
    return mustChangePassword ? "/admin/change-password" : "/admin/dashboard";
  }
  if (role === "organization") {
    return "/org/dashboard";
  }
  return mustChangePassword ? "/reviewer/change-password" : "/reviewer/dashboard";
}
