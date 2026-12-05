import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { Admin } from "../../models/Admin";
import { MemberRole } from "../../models/MemberRole";
import { ROLES, Role } from "./constants";

export interface AuthActor {
  id: string;
  role: Role;
}

export interface AuthenticatedRequest extends Request {
  actor?: AuthActor;
}

interface JwtPayload {
  admin_id?: string;
  userId?: string;
  id?: string;
  safelink_id?: string;
  role?: string;
  token_version?: number;
}

function isValidRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/**
 * Resolves the authenticated actor from a signed JWT (or dev stub when explicitly enabled).
 * Never trusts an unverified client-sent role header in production.
 */
export async function resolveActor(req: Request): Promise<AuthActor | null> {
  const authHeader = req.headers.authorization;
  const jwtSecret = process.env.JWT_SECRET;

  if (authHeader && authHeader.startsWith("Bearer ") && jwtSecret) {
    const token = authHeader.substring(7).trim();
    if (!token) return null;

    try {
      const decoded = jwt.verify(token, jwtSecret) as JwtPayload;

      if (decoded.role === "admin" && decoded.admin_id) {
        const admin = await Admin.findOne({ admin_id: decoded.admin_id });
        if (!admin || decoded.token_version !== admin.token_version) {
          return null;
        }
        return { id: admin.admin_id, role: "admin" };
      }

      const userId = decoded.userId || decoded.safelink_id || decoded.id;
      if (userId) {
        const memberRecord = await MemberRole.findOne({ userId: String(userId) });
        const resolvedRole: Role = memberRecord
          ? memberRecord.role
          : isValidRole(decoded.role)
            ? decoded.role
            : "user";
        return { id: String(userId), role: resolvedRole };
      }
    } catch {
      return null;
    }
  }

  if (
    process.env.NODE_ENV !== "production" &&
    process.env.ALLOW_DEV_AUTH_STUB === "true"
  ) {
    const stubRole =
      (req.headers["x-dev-role"] as string | undefined) ||
      process.env.DEV_STUB_ROLE;
    const stubId =
      (req.headers["x-dev-actor-id"] as string | undefined) ||
      process.env.DEV_STUB_ACTOR_ID ||
      "dev-stub-actor";
    if (isValidRole(stubRole)) {
      return { id: String(stubId), role: stubRole };
    }
  }

  return null;
}

/**
 * Express middleware enforcing that the server-verified actor has one of the allowed roles.
 */
export function requireRole(...roles: Role[]) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const actor = await resolveActor(req);

    if (!actor) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (!roles.includes(actor.role)) {
      res.status(403).json({ message: "Insufficient permissions." });
      return;
    }

    req.actor = actor;
    next();
  };
}
