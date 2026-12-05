import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomBytes } from "crypto";
import { Session, Language, ISession } from "../models/Session";
import {
  clearSessionCookies,
  createCsrfToken,
  SessionRequest,
  setCsrfCookie,
  setSessionCookies,
} from "../middleware/sessionAuthMiddleware";
import Conversation from "../models/Conversation";
import { cleanupAnonymousSessionOnLogout } from "../services/anonymousCleanupService";

const generateSafeLinkId = (): string => {
  return `SL-${randomBytes(4).toString("hex").toUpperCase()}`;
};

const isValidLanguage = (language: unknown): language is Language => {
  return (
    language === "am" ||
    language === "om" ||
    language === "ti" ||
    language === "en"
  );
};

const getSessionTtlMs = (): number => {
  const hours = Number(process.env.SESSION_TTL_HOURS || 168);
  return (Number.isFinite(hours) && hours > 0 ? hours : 168) * 60 * 60 * 1000;
};

const signSessionToken = (session: ISession): string => {
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT secret is not configured.");
  }

  const remainingSeconds = session.expires_at
    ? Math.floor((session.expires_at.getTime() - Date.now()) / 1000)
    : Math.floor(getSessionTtlMs() / 1000);

  if (remainingSeconds < 1) {
    throw new Error("Cannot issue a token for an expired session.");
  }

  return jwt.sign(
    {
      safelink_id: session.safelink_id,
      role: "user",
      token_version: session.token_version ?? 0,
    },
    jwtSecret,
    { expiresIn: remainingSeconds, algorithm: "HS256" },
  );
};

const setAuthenticatedSession = (
  res: Response,
  session: ISession,
): string => {
  const token = signSessionToken(session);
  const csrfToken = createCsrfToken();
  const maxAgeSeconds = Math.floor(
    (session.expires_at.getTime() - Date.now()) / 1000,
  );
  setSessionCookies(res, token, maxAgeSeconds, csrfToken);
  return csrfToken;
};

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const DUMMY_BCRYPT_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8uT8A1w8tI1kD0T6R0wP1hW6yX5k2S";

// POST /session/create
export const createSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { language = "en", password, consentAccepted } = req.body ?? {};

    if (!isValidLanguage(language)) {
      res.status(400).json({
        message: "Invalid language. Use am, om, ti, or en.",
      });
      return;
    }

    if (consentAccepted !== true) {
      res.status(400).json({
        code: "CONSENT_REQUIRED",
        message: "Informed consent is required before creating a session.",
      });
      return;
    }

    if (password !== undefined && password !== null) {
      if (typeof password !== "string") {
        res.status(400).json({
          message: "Password must be a string.",
        });
        return;
      }

      if (password.length < 4 || password.length > 20) {
        res.status(400).json({
          message: "Password must be between 4 and 20 characters.",
        });
        return;
      }
    }

    let password_hash: string | null = null;
    if (password) {
      password_hash = await bcrypt.hash(password, 10);
    }

    let safelink_id = generateSafeLinkId();
    while (await Session.exists({ safelink_id })) {
      safelink_id = generateSafeLinkId();
    }

    const expires_at = new Date(Date.now() + getSessionTtlMs());

    const session = await Session.create({
      safelink_id,
      password_hash,
      language,
      token_version: 0,
      revoked_at: null,
      expires_at,
      consent_accepted_at: new Date(),
    });

    const csrfToken = setAuthenticatedSession(res, session);

    res.status(201).json({
      message: "Private session created successfully",
      csrfToken,
      session: {
        safelink_id: session.safelink_id,
        account_type: session.account_type ?? "anonymous",
        language: session.language,
        created_at: session.created_at,
        expires_at: session.expires_at,
      },
    });
  } catch (error) {
    console.error("Create session error:", error);

    res.status(500).json({
      message: "Failed to create private session",
    });
  }
};

// POST /session/login
export const loginSession = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { safelink_id, password } = req.body ?? {};

    if (!safelink_id || typeof safelink_id !== "string") {
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    const session = await Session.findOne({ safelink_id: safelink_id.trim() });

    if (!session) {
      await bcrypt.compare(
        typeof password === "string" ? password : "",
        DUMMY_BCRYPT_HASH,
      );
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    if (session.revoked_at) {
      res.status(401).json({
        message: "This session has been revoked.",
      });
      return;
    }

    if (session.expires_at && session.expires_at.getTime() <= Date.now()) {
      res.status(401).json({
        message: "This session has expired. Please create a new session.",
      });
      return;
    }

    if (
      session.lockout_until &&
      session.lockout_until.getTime() > Date.now()
    ) {
      res.status(429).json({
        message:
          "Too many failed attempts. Please wait a few minutes and try again.",
      });
      return;
    }

    if (session.password_hash) {
      if (!password || typeof password !== "string") {
        res.status(401).json({
          message: "Password is required for this session.",
        });
        return;
      }

      const passwordMatch = await bcrypt.compare(
        password,
        session.password_hash,
      );

      if (!passwordMatch) {
        session.failed_login_attempts = (session.failed_login_attempts ?? 0) + 1;
        if (session.failed_login_attempts >= MAX_FAILED_ATTEMPTS) {
          session.lockout_until = new Date(Date.now() + LOCKOUT_DURATION_MS);
          session.failed_login_attempts = 0;
        }
        await session.save();
        res.status(401).json({
          message: "ID or password is incorrect.",
        });
        return;
      }
    }

    let shouldSave = false;
    if (!session.expires_at) {
      session.expires_at = new Date(Date.now() + getSessionTtlMs());
      shouldSave = true;
    }
    if (session.failed_login_attempts || session.lockout_until) {
      session.failed_login_attempts = 0;
      session.lockout_until = null;
      shouldSave = true;
    }
    if (shouldSave) {
      await session.save();
    }

    const csrfToken = setAuthenticatedSession(res, session);

    res.status(200).json({
      message: "Session login successful",
      csrfToken,
      session: {
        safelink_id: session.safelink_id,
        account_type: session.account_type ?? "anonymous",
        language: session.language,
        created_at: session.created_at,
        expires_at: session.expires_at,
      },
    });
  } catch (error) {
    console.error("Login session error:", error);

    res.status(500).json({
      message: "Failed to login to session",
    });
  }
};

export const issueCsrfToken = async (
  req: SessionRequest,
  res: Response,
): Promise<void> => {
  const userSession = req.userSession;
  if (!userSession) {
    res.status(401).json({ message: "Session authentication required." });
    return;
  }

  const csrfToken = createCsrfToken();
  setCsrfCookie(
    res,
    csrfToken,
    Math.max(1, userSession.exp - Math.floor(Date.now() / 1000)),
  );
  res.status(200).json({ csrfToken });
};

// POST /session/logout — invalidates active JWTs while preserving session ID for re-login
export const logoutSession = async (
  req: SessionRequest,
  res: Response,
): Promise<void> => {
  try {
    const safelink_id = req.userSession?.safelink_id;
    if (!safelink_id) {
      res.status(401).json({ message: "Session authentication required." });
      return;
    }

    const session = await Session.findOne({ safelink_id });
    if (!session) {
      res.status(404).json({ message: "Session not found." });
      return;
    }

    await cleanupAnonymousSessionOnLogout(safelink_id);

    session.token_version = (session.token_version ?? 0) + 1;
    await session.save();

    clearSessionCookies(res);
    res.status(200).json({
      message: "Session logged out successfully.",
    });
  } catch (error) {
    console.error("Logout session error:", error);
    res.status(500).json({ message: "Failed to logout session." });
  }
};

// POST /session/revoke and DELETE /session/me — permanently revokes session & hides user threads
export const revokeSession = async (
  req: SessionRequest,
  res: Response,
): Promise<void> => {
  try {
    const safelink_id = req.userSession?.safelink_id;
    if (!safelink_id) {
      res.status(401).json({ message: "Session authentication required." });
      return;
    }

    const session = await Session.findOne({ safelink_id });
    if (!session) {
      res.status(404).json({ message: "Session not found." });
      return;
    }

    session.revoked_at = new Date();
    session.token_version = (session.token_version ?? 0) + 1;
    await session.save();

    await Conversation.updateMany(
      { session_id: safelink_id },
      { $set: { hidden_for_user: true } },
    );

    clearSessionCookies(res);
    res.status(200).json({
      message: "Session permanently revoked.",
    });
  } catch (error) {
    console.error("Revoke session error:", error);
    res.status(500).json({ message: "Failed to revoke session." });
  }
};

// GET /session/:id — strictly owner-only
export const getSession = async (
  req: SessionRequest,
  res: Response,
): Promise<void> => {
  try {
    const { id } = req.params;

    if (!req.userSession || req.userSession.safelink_id !== id) {
      res.status(403).json({
        message: "Access denied.",
      });
      return;
    }

    const session = await Session.findOne({
      safelink_id: id,
    });

    if (!session || session.revoked_at) {
      res.status(404).json({
        message: "Session not found.",
      });
      return;
    }

    res.status(200).json({
      session: {
        safelink_id: session.safelink_id,
        account_type: session.account_type ?? "anonymous",
        language: session.language,
        created_at: session.created_at,
        expires_at: session.expires_at,
      },
    });
  } catch (error) {
    console.error("Get session error:", error);

    res.status(500).json({
      message: "Failed to get session.",
    });
  }
};
