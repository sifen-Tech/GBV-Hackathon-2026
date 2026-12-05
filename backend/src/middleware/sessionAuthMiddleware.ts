import { Request, Response, NextFunction } from "express";
import { randomBytes, timingSafeEqual } from "crypto";
import jwt from "jsonwebtoken";
import { Session } from "../models/Session";
import { isAllowedFrontendOrigin } from "../config/allowedOrigins";

export const SESSION_COOKIE_NAME = "__Host-safelink_session";
export const CSRF_COOKIE_NAME = "__Host-safelink_csrf";

export interface UserSessionTokenPayload {
  safelink_id: string;
  role: "user";
  token_version: number;
  exp: number;
}

export interface SessionRequest extends Request {
  userSession?: UserSessionTokenPayload;
}

const getCookie = (req: Request, name: string): string | null => {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;

    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }

  return null;
};

const appendCookie = (res: Response, cookie: string): void => {
  res.append("Set-Cookie", cookie);
};

export const createCsrfToken = (): string =>
  randomBytes(32).toString("base64url");

export const setSessionCookies = (
  res: Response,
  sessionToken: string,
  maxAgeSeconds: number,
  csrfToken: string,
): void => {
  appendCookie(
    res,
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=${maxAgeSeconds}`,
  );
  setCsrfCookie(res, csrfToken, maxAgeSeconds);
};

export const setCsrfCookie = (
  res: Response,
  csrfToken: string,
  maxAgeSeconds = 3600,
): void => {
  appendCookie(
    res,
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; Secure; SameSite=None; Max-Age=${maxAgeSeconds}`,
  );
};

export const clearSessionCookies = (res: Response): void => {
  const expired = "Path=/; Secure; SameSite=None; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT";
  appendCookie(res, `${SESSION_COOKIE_NAME}=; HttpOnly; ${expired}`);
  appendCookie(res, `${CSRF_COOKIE_NAME}=; ${expired}`);
};

export const sessionOriginMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const origin = req.get("origin");
  if (!origin || !isAllowedFrontendOrigin(origin)) {
    res.status(403).json({ message: "Request origin is not allowed." });
    return;
  }

  next();
};

export const sessionCsrfMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const cookieToken = getCookie(req, CSRF_COOKIE_NAME);
  const headerToken = req.get("x-csrf-token");

  if (!cookieToken || !headerToken) {
    res.status(403).json({ message: "CSRF token is required." });
    return;
  }

  const cookieBuffer = Buffer.from(cookieToken);
  const headerBuffer = Buffer.from(headerToken);
  if (
    cookieBuffer.length !== headerBuffer.length ||
    !timingSafeEqual(cookieBuffer, headerBuffer)
  ) {
    res.status(403).json({ message: "CSRF token is invalid." });
    return;
  }

  next();
};

export const verifyUserSessionToken = async (
  token: string,
): Promise<{
  payload: UserSessionTokenPayload | null;
  error?: { status: number; message: string };
}> => {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    return {
      payload: null,
      error: { status: 500, message: "JWT secret is not configured." },
    };
  }

  let decoded: jwt.JwtPayload;
  try {
    decoded = jwt.verify(token, jwtSecret, {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;
  } catch {
    return {
      payload: null,
      error: { status: 401, message: "Invalid or expired session token." },
    };
  }

  if (
    decoded.role !== "user" ||
    typeof decoded.safelink_id !== "string" ||
    decoded.safelink_id.length === 0 ||
    !Number.isInteger(decoded.token_version) ||
    (decoded.token_version as number) < 0 ||
    typeof decoded.exp !== "number"
  ) {
    return {
      payload: null,
      error: { status: 403, message: "User session access required." },
    };
  }

  const session = await Session.findOne({
    safelink_id: decoded.safelink_id,
  }).select("safelink_id token_version revoked_at expires_at");

  if (!session) {
    return {
      payload: null,
      error: { status: 401, message: "Session not found." },
    };
  }

  if (session.revoked_at) {
    return {
      payload: null,
      error: { status: 401, message: "Session has been revoked." },
    };
  }

  if (
    !(session.expires_at instanceof Date) ||
    !Number.isFinite(session.expires_at.getTime()) ||
    session.expires_at.getTime() <= Date.now()
  ) {
    return {
      payload: null,
      error: { status: 401, message: "Session has expired." },
    };
  }

  if (decoded.token_version !== (session.token_version ?? 0)) {
    return {
      payload: null,
      error: { status: 401, message: "Session token has been logged out." },
    };
  }

  return {
    payload: {
      safelink_id: decoded.safelink_id,
      role: "user",
      token_version: decoded.token_version as number,
      exp: decoded.exp,
    },
  };
};

export const sessionAuthMiddleware = async (
  req: SessionRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const token = getCookie(req, SESSION_COOKIE_NAME);
    if (!token) {
      res.status(401).json({
        message: "Session authentication required.",
      });
      return;
    }

    const result = await verifyUserSessionToken(token);
    if (!result.payload) {
      res
        .status(result.error?.status ?? 401)
        .json({ message: result.error?.message ?? "Unauthorized." });
      return;
    }

    req.userSession = result.payload;
    next();
  } catch (error) {
    console.error("Session authentication error:", error);
    res.status(500).json({
      message: "Unable to verify session authentication.",
    });
  }
};
