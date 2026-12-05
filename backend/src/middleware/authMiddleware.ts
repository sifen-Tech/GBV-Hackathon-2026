import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { Admin } from "../models/Admin";
import Advisor from "../models/Advisor";
import { Organization } from "../models/Organization";
import { Reviewer } from "../models/Reviewer";
import { Session } from "../models/Session";
import type { AccountRole } from "../utils/idGenerator";

export const AUTH_COOKIE_NAME = "safelink_auth";

export interface AuthTokenPayload {
  sub?: string;
  id?: string;
  role: AccountRole | string;
  token_version?: number;
  admin_id?: string;
  advisor_id?: string;
  reviewer_id?: string;
  safelink_id?: string;
  org_id?: string;
}

export interface AuthenticatedActor {
  id: string;
  role: AccountRole;
  token_version: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedActor;
  admin?: {
    admin_id: string;
    role: string;
    token_version: number;
  };
  advisor?: {
    advisor_id: string;
    role: string;
    token_version?: number;
  };
  reviewer?: {
    reviewer_id: string;
    role: string;
    token_version: number;
  };
  survivor?: {
    safelink_id: string;
    role: string;
    token_version: number;
  };
  organization?: {
    org_id: string;
    role: string;
    token_version: number;
  };
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawVal = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function extractAuthToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookies = parseCookies(req.headers.cookie);
  if (cookies[AUTH_COOKIE_NAME]) {
    return cookies[AUTH_COOKIE_NAME];
  }

  return null;
}

export function signAuthToken(actor: AuthenticatedActor): string {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT secret is not configured.");
  }

  const roleSpecific: Record<string, string> = {};
  if (actor.role === "admin") roleSpecific.admin_id = actor.id;
  if (actor.role === "advisor") roleSpecific.advisor_id = actor.id;
  if (actor.role === "reviewer") roleSpecific.reviewer_id = actor.id;
  if (actor.role === "survivor") roleSpecific.safelink_id = actor.id;
  if (actor.role === "organization") roleSpecific.org_id = actor.id;

  return jwt.sign(
    {
      sub: actor.id,
      id: actor.id,
      role: actor.role,
      token_version: actor.token_version,
      ...roleSpecific,
    },
    jwtSecret,
    { expiresIn: "2h" },
  );
}

export function setAuthCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === "production";
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    maxAge: 2 * 60 * 60 * 1000,
    path: "/",
  });
}

export function clearAuthCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === "production";
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
  });
}

function normalizeRole(rawRole: unknown): AccountRole | null {
  if (rawRole === "survivor" || rawRole === "user") return "survivor";
  if (rawRole === "advisor") return "advisor";
  if (rawRole === "admin") return "admin";
  if (rawRole === "reviewer") return "reviewer";
  if (rawRole === "organization") return "organization";
  return null;
}

export async function verifyAndLoadActor(
  token: string,
): Promise<AuthenticatedActor | null> {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT secret is not configured.");
  }

  let decoded: AuthTokenPayload;
  try {
    decoded = jwt.verify(token, jwtSecret) as AuthTokenPayload;
  } catch {
    return null;
  }

  const role = normalizeRole(decoded.role);
  if (!role) return null;

  const id =
    (typeof decoded.id === "string" && decoded.id.trim()) ||
    (typeof decoded.sub === "string" && decoded.sub.trim()) ||
    (role === "admin" && typeof decoded.admin_id === "string"
      ? decoded.admin_id.trim()
      : "") ||
    (role === "advisor" && typeof decoded.advisor_id === "string"
      ? decoded.advisor_id.trim()
      : "") ||
    (role === "reviewer" && typeof decoded.reviewer_id === "string"
      ? decoded.reviewer_id.trim()
      : "") ||
    (role === "survivor" && typeof decoded.safelink_id === "string"
      ? decoded.safelink_id.trim()
      : "") ||
    (role === "organization" && typeof decoded.org_id === "string"
      ? decoded.org_id.trim()
      : "");

  if (!id) return null;

  const tokenVersion =
    typeof decoded.token_version === "number" ? decoded.token_version : 0;

  if (role === "survivor") {
    const session = await Session.findOne({ safelink_id: id })
      .select("safelink_id token_version")
      .lean();
    if (!session) return null;
    if ((session.token_version ?? 0) !== tokenVersion) return null;
    return { id: session.safelink_id, role: "survivor", token_version: tokenVersion };
  }

  if (role === "advisor") {
    const advisor = await Advisor.findOne({ advisor_id: id })
      .select("advisor_id active token_version")
      .lean();
    if (!advisor || !advisor.active) return null;
    if ((advisor.token_version ?? 0) !== tokenVersion) return null;
    return { id: advisor.advisor_id, role: "advisor", token_version: tokenVersion };
  }

  if (role === "admin") {
    const admin = await Admin.findOne({ admin_id: id })
      .select("admin_id token_version")
      .lean();
    if (!admin) return null;
    if ((admin.token_version ?? 0) !== tokenVersion) return null;
    return { id: admin.admin_id, role: "admin", token_version: tokenVersion };
  }

  if (role === "reviewer") {
    const reviewer = await Reviewer.findOne({ reviewer_id: id })
      .select("reviewer_id active token_version")
      .lean();
    if (!reviewer || !reviewer.active) return null;
    if ((reviewer.token_version ?? 0) !== tokenVersion) return null;
    return { id: reviewer.reviewer_id, role: "reviewer", token_version: tokenVersion };
  }

  if (role === "organization") {
    const org = await Organization.findOne({ org_id: id })
      .select("org_id active token_version")
      .lean();
    if (!org || !org.active) return null;
    if ((org.token_version ?? 0) !== tokenVersion) return null;
    return { id: org.org_id, role: "organization", token_version: tokenVersion };
  }

  return null;
}

export function attachActorToRequest(
  req: AuthenticatedRequest,
  actor: AuthenticatedActor,
): void {
  req.auth = actor;
  if (actor.role === "admin") {
    req.admin = {
      admin_id: actor.id,
      role: "admin",
      token_version: actor.token_version,
    };
  } else if (actor.role === "advisor") {
    req.advisor = {
      advisor_id: actor.id,
      role: "advisor",
      token_version: actor.token_version,
    };
  } else if (actor.role === "reviewer") {
    req.reviewer = {
      reviewer_id: actor.id,
      role: "reviewer",
      token_version: actor.token_version,
    };
  } else if (actor.role === "survivor") {
    req.survivor = {
      safelink_id: actor.id,
      role: "survivor",
      token_version: actor.token_version,
    };
  } else if (actor.role === "organization") {
    req.organization = {
      org_id: actor.id,
      role: "organization",
      token_version: actor.token_version,
    };
  }
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractAuthToken(req);
    if (!token) {
      res.status(401).json({
        message: "Authentication required.",
      });
      return;
    }

    const actor = await verifyAndLoadActor(token);
    if (!actor) {
      res.status(401).json({
        message: "Invalid, expired, or revoked authentication session.",
      });
      return;
    }

    attachActorToRequest(req, actor);
    next();
  } catch (error) {
    console.error("Authentication error:", error);
    res.status(500).json({
      message: "Authentication check failed.",
    });
  }
}

export function requireRole(...allowedRoles: AccountRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({
        message: "Authentication required.",
      });
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        message: "Access denied for this role.",
      });
      return;
    }

    next();
  };
}

export async function revokeTokenForActor(
  role: AccountRole,
  id: string,
): Promise<void> {
  if (role === "survivor") {
    await Session.updateOne(
      { safelink_id: id },
      { $inc: { token_version: 1 } },
    );
  } else if (role === "advisor") {
    await Advisor.updateOne(
      { advisor_id: id },
      { $inc: { token_version: 1 } },
    );
  } else if (role === "admin") {
    await Admin.updateOne(
      { admin_id: id },
      { $inc: { token_version: 1 } },
    );
  } else if (role === "reviewer") {
    await Reviewer.updateOne(
      { reviewer_id: id },
      { $inc: { token_version: 1 } },
    );
  } else if (role === "organization") {
    await Organization.updateOne(
      { org_id: id },
      { $inc: { token_version: 1 } },
    );
  }
}
