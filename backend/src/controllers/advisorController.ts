import { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto";

import * as advisorService from "../services/advisorService";
import Advisor from "../models/Advisor";
import {
  AdvisorRequest,
} from "../middleware/advisorAuthMiddleware";
import {
  ConversationRequest,
} from "../middleware/conversationAuthMiddleware";
import {
  clearAuthCookie,
  extractAuthToken,
  revokeTokenForActor,
  setAuthCookie,
  signAuthToken,
  verifyAndLoadActor,
} from "../middleware/authMiddleware";
import { sanitizeConversationForClient } from "../services/audioStorageService";
import {
  sendAdvisorCredentials,
  sendAdvisorResetOtp,
} from "../services/emailService";
import { createWithUniqueId, isDuplicateKeyError } from "../utils/idGenerator";

async function requireParticipantActor(
  req: Request,
  conversation: { session_id: string; advisor_id: string },
): Promise<{ role: "user" | "advisor"; id: string } | null> {
  const token = extractAuthToken(req);
  if (!token) return null;
  const actor = await verifyAndLoadActor(token);
  if (!actor) return null;
  if (actor.role === "survivor" && conversation.session_id === actor.id) {
    return { role: "user", id: actor.id };
  }
  if (actor.role === "advisor" && conversation.advisor_id === actor.id) {
    return { role: "advisor", id: actor.id };
  }
  return null;
}

export async function requestAdvisor(req: ConversationRequest, res: Response) {
  try {
    let session_id = req.userSession?.safelink_id;
    if (!session_id) {
      const token = extractAuthToken(req);
      const actor = token ? await verifyAndLoadActor(token) : null;
      if (!actor || actor.role !== "survivor") {
        return res.status(401).json({ error: "Survivor authentication required." });
      }
      session_id = actor.id;
    }

    const { advisor_type } = req.body;

    if (!advisorService.isSupportedType(advisor_type)) {
      return res.status(400).json({ error: "Invalid advisor_type." });
    }

    if (
      req.body.session_id !== undefined &&
      req.body.session_id !== session_id
    ) {
      return res.status(403).json({
        error: "session_id does not match the authenticated session.",
      });
    }

    const conversation = await advisorService.createConversationRequest(
      session_id,
      advisor_type
    );

    res.json(sanitizeConversationForClient(conversation, "user"));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to start a conversation.";
    res.status(503).json({ error: message });
  }
}

export async function getConversation(req: ConversationRequest, res: Response) {
  if (req.authorizedConversation) {
    const viewerRole = req.conversationActor?.role ?? "advisor";
    return res.json(sanitizeConversationForClient(req.authorizedConversation, viewerRole));
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const conversation = await advisorService.getConversationById(id);

  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  const actor = await requireParticipantActor(req, conversation);
  if (!actor) {
    return res.status(403).json({ error: "Forbidden." });
  }

  res.json(sanitizeConversationForClient(conversation, actor.role));
}

export async function getConversations(req: ConversationRequest, res: Response) {
  let session_id = req.userSession?.safelink_id;
  if (!session_id) {
    const token = extractAuthToken(req);
    const actor = token ? await verifyAndLoadActor(token) : null;
    if (!actor || actor.role !== "survivor") {
      return res.status(401).json({ error: "Survivor authentication required." });
    }
    session_id = actor.id;
  }

  if (
    req.query.session_id !== undefined &&
    req.query.session_id !== session_id
  ) {
    return res.status(404).json({ error: "Conversations not found." });
  }

  const conversations = await advisorService.getConversationsForSession(session_id);
  res.json(conversations);
}

export async function postMessage(req: ConversationRequest, res: Response) {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existing = req.authorizedConversation ?? (await advisorService.getConversationById(id));
  if (!existing) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  let actorRole: "user" | "advisor" | null = req.conversationActor?.role ?? null;
  let advisorId = req.advisor?.advisor_id ?? existing.advisor_id;
  if (!actorRole) {
    const actor = await requireParticipantActor(req, existing);
    if (!actor) {
      return res.status(403).json({ error: "Forbidden." });
    }
    actorRole = actor.role;
    if (actor.role === "advisor") advisorId = actor.id;
  }

  const { text, urgent } = req.body;
  if (!text) {
    return res.status(400).json({ error: "text is required." });
  }

  const conversation = await advisorService.addMessage(
    id,
    actorRole,
    text,
    advisorId,
    urgent,
  );

  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  res.json(sanitizeConversationForClient(conversation, actorRole));
}

export async function patchMessage(req: ConversationRequest, res: Response) {
  const { text } = req.body;
  const index = Number(req.params.index);
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existing = req.authorizedConversation ?? (await advisorService.getConversationById(id));
  if (!existing) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  let actorRole: "user" | "advisor" | null = req.conversationActor?.role ?? null;
  let advisorId = req.advisor?.advisor_id ?? existing.advisor_id;
  if (!actorRole) {
    const actor = await requireParticipantActor(req, existing);
    if (!actor) {
      return res.status(403).json({ error: "Forbidden." });
    }
    actorRole = actor.role;
    if (actor.role === "advisor") advisorId = actor.id;
  }

  const conversation = await advisorService.editMessage(
    id,
    index,
    text,
    actorRole,
    advisorId,
  );

  if (!conversation) {
    return res.status(404).json({ error: "Conversation or message not found." });
  }

  res.json(sanitizeConversationForClient(conversation, actorRole));
}

export async function postClear(req: ConversationRequest, res: Response) {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existing = req.authorizedConversation ?? (await advisorService.getConversationById(id));
  if (!existing) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  let actorRole: "user" | "advisor" | null = req.conversationActor?.role ?? null;
  if (!actorRole) {
    const actor = await requireParticipantActor(req, existing);
    if (!actor) {
      return res.status(403).json({ error: "Forbidden." });
    }
    actorRole = actor.role;
  }

  const conversation = await advisorService.clearConversation(id);

  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  res.json(sanitizeConversationForClient(conversation, actorRole));
}

export async function deleteConversation(req: ConversationRequest, res: Response) {
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existing = req.authorizedConversation ?? (await advisorService.getConversationById(id));
  if (!existing) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  let actor: { role: "user" | "advisor"; id: string } | null = null;
  if (req.advisor?.advisor_id) {
    actor = { role: "advisor", id: req.advisor.advisor_id };
  } else if (req.conversationActor?.role === "user") {
    actor = { role: "user", id: req.conversationActor.safelink_id };
  } else {
    actor = await requireParticipantActor(req, existing);
  }

  if (!actor) {
    return res.status(403).json({ error: "Forbidden." });
  }

  if (actor.role === "user") {
    const result = await advisorService.permanentlyDeleteConversation(id, actor.id);
    if (!result.deleted) {
      return res.status(404).json({ error: "Conversation not found." });
    }
    return res.json({ status: "deleted", permanent: true });
  }

  const closed = await advisorService.closeForAdvisor(id, actor.id);
  if (!closed) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  res.json({ status: "deleted" });
}

export async function postSuggest(req: ConversationRequest, res: Response) {
  const { types } = req.body;

  if (!Array.isArray(types)) {
    return res.status(400).json({ error: "types must be an array." });
  }

  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const existing = req.authorizedConversation ?? (await advisorService.getConversationById(id));
  if (!existing) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  let advisorId = req.advisor?.advisor_id;
  if (!advisorId) {
    const actor = await requireParticipantActor(req, existing);
    if (!actor || actor.role !== "advisor") {
      return res.status(403).json({ error: "Forbidden." });
    }
    advisorId = actor.id;
  }

  const conversation = await advisorService.suggestAdvisorTypes(id, types, advisorId);

  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found." });
  }

  res.json(sanitizeConversationForClient(conversation, "advisor"));
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const DUMMY_BCRYPT_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8uT8A1w8tI1kD0T6R0wP1hW6yX5k2S";

const generateTemporaryPassword = (): string => {
  return randomBytes(9).toString("base64url").slice(0, 12);
};

const generateOtp = (): string => {
  return randomInt(100000, 1000000).toString();
};

const hashResetToken = (token: string): string => {
  return createHash("sha256").update(token).digest("hex");
};

const safeEqualHex = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
};

export const createAdvisor = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const {
      name,
      email,
      gender,
      type,
      phone_number,
      location,
      working_hours,
      active,
    } = req.body;

    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

    if (!name || typeof name !== "string" || !name.trim()) {
      res.status(400).json({
        message: "Advisor name is required.",
      });
      return;
    }

    if (!email || typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
      res.status(400).json({
        message: "A valid advisor email address is required.",
      });
      return;
    }

    if (!gender || !["male", "female"].includes(gender)) {
      res.status(400).json({
        message: "Advisor gender must be male or female.",
      });
      return;
    }

    if (!type || !["medical", "legal", "psychological"].includes(type)) {
      res.status(400).json({
        message:
          "Advisor type must be medical, legal, or psychological. The RAG AI system replaces the General Advisor role.",
      });
      return;
    }

    if (!phone_number || typeof phone_number !== "string" || !phone_number.trim()) {
      res.status(400).json({
        message: "Phone number is required.",
      });
      return;
    }

    if (!location || typeof location !== "string" || !location.trim()) {
      res.status(400).json({
        message: "Location is required.",
      });
      return;
    }

    if (
      !working_hours ||
      typeof working_hours !== "object" ||
      typeof working_hours.start !== "string" ||
      typeof working_hours.end !== "string" ||
      !TIME_REGEX.test(working_hours.start.trim()) ||
      !TIME_REGEX.test(working_hours.end.trim())
    ) {
      res.status(400).json({
        message: "Valid working hours (HH:MM start and end) are required.",
      });
      return;
    }

    if (working_hours.start.trim() === working_hours.end.trim()) {
      res.status(400).json({
        message: "Working hours start and end times cannot be the same.",
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingAdvisor = await Advisor.findOne({
      email: normalizedEmail,
    });

    if (existingAdvisor) {
      res.status(409).json({
        message: "An advisor with this email already exists.",
      });
      return;
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);

    const advisor = await createWithUniqueId(
      "ADV",
      async (advisor_id) =>
        Advisor.create({
          advisor_id,
          name: name.trim(),
          email: normalizedEmail,
          gender,
          type,
          phone_number: phone_number.trim(),
          location: location.trim(),
          working_hours: {
            start: working_hours.start.trim(),
            end: working_hours.end.trim(),
          },
          active: typeof active === "boolean" ? active : true,
          passwordHash,
          mustChangePassword: true,
          token_version: 0,
          resetOtpHash: null,
          resetOtpExpires: null,
          resetOtpAttempts: 0,
          resetTokenHash: null,
          resetTokenExpires: null,
        }),
      "advisor_id",
    );

    try {
      await sendAdvisorCredentials(
        advisor.email,
        advisor.name,
        advisor.advisor_id,
        temporaryPassword,
      );
    } catch (emailError) {
      console.error("Send advisor credentials email error:", emailError);

      await Advisor.deleteOne({
        _id: advisor._id,
      });

      res.status(500).json({
        message:
          "Advisor account could not be created because the credentials email could not be sent.",
      });

      return;
    }

    res.status(201).json({
      message: "Advisor created successfully.",
      advisor: {
        id: advisor._id,
        advisor_id: advisor.advisor_id,
        name: advisor.name,
        email: advisor.email,
        gender: advisor.gender,
        type: advisor.type,
        phone_number: advisor.phone_number,
        location: advisor.location,
        working_hours: advisor.working_hours,
        active: advisor.active,
        mustChangePassword: advisor.mustChangePassword,
      },
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "An advisor with this email already exists.",
      });
      return;
    }

    console.error("Create advisor error:", error);

    res.status(500).json({
      message: "Failed to create advisor.",
    });
  }
};

export const loginAdvisor = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { advisor_id, password } = req.body ?? {};

    if (!advisor_id || typeof advisor_id !== "string" || !password || typeof password !== "string") {
      await bcrypt.compare(typeof password === "string" ? password : "", DUMMY_BCRYPT_HASH);
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      advisor_id: advisor_id.trim(),
    });

    if (!advisor) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    if (advisor.lockout_until && advisor.lockout_until.getTime() > Date.now()) {
      res.status(429).json({
        message: "Too many failed attempts. Please wait a few minutes and try again.",
      });
      return;
    }

    const passwordMatch = await bcrypt.compare(password, advisor.passwordHash);

    if (!passwordMatch || !advisor.active) {
      if (!passwordMatch) {
        advisor.failed_login_attempts = (advisor.failed_login_attempts ?? 0) + 1;
        if (advisor.failed_login_attempts >= MAX_FAILED_ATTEMPTS) {
          advisor.lockout_until = new Date(Date.now() + LOCKOUT_DURATION_MS);
          advisor.failed_login_attempts = 0;
        }
        await advisor.save();
      }
      res.status(401).json({
        message: "ID or password is incorrect.",
      });
      return;
    }

    if (advisor.failed_login_attempts || advisor.lockout_until) {
      advisor.failed_login_attempts = 0;
      advisor.lockout_until = null;
      await advisor.save();
    }

    const token = signAuthToken({
      id: advisor.advisor_id,
      role: "advisor",
      token_version: advisor.token_version ?? 0,
    });
    setAuthCookie(res, token);

    res.status(200).json({
      message: "Advisor login successful.",
      token,
      role: "advisor",
      advisor: {
        advisor_id: advisor.advisor_id,
        name: advisor.name,
        email: advisor.email,
        gender: advisor.gender,
        type: advisor.type,
        phone_number: advisor.phone_number,
        location: advisor.location,
        working_hours: advisor.working_hours,
        active: advisor.active,
        mustChangePassword: advisor.mustChangePassword,
      },
    });
  } catch (error) {
    console.error("Advisor login error:", error);

    res.status(500).json({
      message: "Failed to login advisor.",
    });
  }
};

export const changeAdvisorPassword = async (
  req: AdvisorRequest,
  res: Response,
): Promise<void> => {
  try {
    const advisor_id = req.advisor?.advisor_id;

    if (!advisor_id) {
      res.status(401).json({
        message: "Advisor authentication required.",
      });
      return;
    }

    const { newPassword, confirmPassword } = req.body;

    if (!newPassword || typeof newPassword !== "string") {
      res.status(400).json({
        message: "New password is required.",
      });
      return;
    }

    if (!confirmPassword || typeof confirmPassword !== "string") {
      res.status(400).json({
        message: "Confirm password is required.",
      });
      return;
    }

    if (newPassword.length < 8 || newPassword.length > 72) {
      res.status(400).json({
        message: "Password must be between 8 and 72 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      res.status(400).json({
        message: "Passwords do not match.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      advisor_id,
    });

    if (!advisor) {
      res.status(404).json({
        message: "Advisor account not found.",
      });
      return;
    }

    if (!advisor.active) {
      res.status(403).json({
        message: "This advisor account is inactive.",
      });
      return;
    }

    const samePassword = await bcrypt.compare(
      newPassword,
      advisor.passwordHash,
    );

    if (samePassword) {
      res.status(400).json({
        message: "New password must be different from the current password.",
      });
      return;
    }

    advisor.passwordHash = await bcrypt.hash(newPassword, 10);
    advisor.mustChangePassword = false;
    advisor.token_version = (advisor.token_version ?? 0) + 1;

    await advisor.save();

    const token = signAuthToken({
      id: advisor.advisor_id,
      role: "advisor",
      token_version: advisor.token_version,
    });
    setAuthCookie(res, token);

    res.status(200).json({
      message: "Password changed successfully.",
      token,
    });
  } catch (error) {
    console.error("Change advisor password error:", error);

    res.status(500).json({
      message: "Failed to change password.",
    });
  }
};

export const logoutAdvisor = async (
  req: AdvisorRequest,
  res: Response,
): Promise<void> => {
  try {
    const advisor_id = req.advisor?.advisor_id;

    if (!advisor_id) {
      res.status(401).json({
        message: "Advisor authentication required.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      advisor_id,
    });

    if (!advisor) {
      res.status(401).json({
        message: "Advisor account not found.",
      });
      return;
    }

    advisor.token_version = (advisor.token_version ?? 0) + 1;
    await advisor.save();
    await revokeTokenForActor("advisor", advisor_id);
    clearAuthCookie(res);

    res.status(200).json({
      message: "Advisor logged out successfully.",
    });
  } catch (error) {
    console.error("Advisor logout error:", error);

    res.status(500).json({
      message: "Failed to logout advisor.",
    });
  }
};

export const forgotAdvisorPassword = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { email } = req.body;

    if (!email || typeof email !== "string") {
      res.status(400).json({
        message: "Email is required.",
      });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();

    const advisor = await Advisor.findOne({
      email: normalizedEmail,
    });

    if (!advisor || !advisor.active) {
      res.status(200).json({
        message:
          "If an advisor account exists with this email, a verification code has been sent.",
      });
      return;
    }

    const otp = generateOtp();
    const otpHash = await bcrypt.hash(otp, 10);

    advisor.resetOtpHash = otpHash;
    advisor.resetOtpExpires = new Date(Date.now() + 10 * 60 * 1000);
    advisor.resetOtpAttempts = 0;
    advisor.resetTokenHash = null;
    advisor.resetTokenExpires = null;

    await advisor.save();

    try {
      await sendAdvisorResetOtp(advisor.email, advisor.name, otp);
    } catch (emailError) {
      console.error("Send reset OTP email error:", emailError);

      advisor.resetOtpHash = null;
      advisor.resetOtpExpires = null;
      advisor.resetOtpAttempts = 0;

      await advisor.save();

      res.status(500).json({
        message: "Failed to send password reset email.",
      });

      return;
    }

    res.status(200).json({
      message:
        "If an advisor account exists with this email, a verification code has been sent.",
    });
  } catch (error) {
    console.error("Forgot advisor password error:", error);

    res.status(500).json({
      message: "Failed to process password reset request.",
    });
  }
};

export const verifyAdvisorResetOtp = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { email, otp } = req.body;

    if (!email || typeof email !== "string") {
      res.status(400).json({
        message: "Email is required.",
      });
      return;
    }

    if (!otp || typeof otp !== "string") {
      res.status(400).json({
        message: "OTP is required.",
      });
      return;
    }

    if (!/^\d{6}$/.test(otp)) {
      res.status(400).json({
        message: "OTP must be a 6-digit number.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      email: email.trim().toLowerCase(),
    });

    if (!advisor) {
      res.status(400).json({
        message: "Invalid or expired OTP.",
      });
      return;
    }

    if (!advisor.resetOtpHash || !advisor.resetOtpExpires) {
      res.status(400).json({
        message: "Invalid or expired OTP.",
      });
      return;
    }

    if (advisor.resetOtpExpires.getTime() < Date.now()) {
      advisor.resetOtpHash = null;
      advisor.resetOtpExpires = null;
      advisor.resetOtpAttempts = 0;

      await advisor.save();

      res.status(400).json({
        message: "OTP has expired. Please request a new code.",
      });
      return;
    }

    if (advisor.resetOtpAttempts >= 5) {
      res.status(429).json({
        message: "Too many incorrect OTP attempts. Please request a new code.",
      });
      return;
    }

    const otpMatch = await bcrypt.compare(otp, advisor.resetOtpHash);

    if (!otpMatch) {
      advisor.resetOtpAttempts += 1;

      await advisor.save();

      res.status(400).json({
        message: "Invalid OTP.",
      });
      return;
    }

    const resetToken = randomBytes(32).toString("hex");
    const resetTokenHash = hashResetToken(resetToken);

    advisor.resetTokenHash = resetTokenHash;
    advisor.resetTokenExpires = new Date(Date.now() + 10 * 60 * 1000);
    advisor.resetOtpHash = null;
    advisor.resetOtpExpires = null;
    advisor.resetOtpAttempts = 0;

    await advisor.save();

    res.status(200).json({
      message: "OTP verified successfully.",
      resetToken,
    });
  } catch (error) {
    console.error("Verify advisor reset OTP error:", error);

    res.status(500).json({
      message: "Failed to verify OTP.",
    });
  }
};

export const resetAdvisorPassword = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { email, resetToken, newPassword, confirmPassword } = req.body;

    if (!email || typeof email !== "string") {
      res.status(400).json({
        message: "Email is required.",
      });
      return;
    }

    if (!resetToken || typeof resetToken !== "string") {
      res.status(400).json({
        message: "Reset token is required.",
      });
      return;
    }

    if (!newPassword || typeof newPassword !== "string") {
      res.status(400).json({
        message: "New password is required.",
      });
      return;
    }

    if (!confirmPassword || typeof confirmPassword !== "string") {
      res.status(400).json({
        message: "Confirm password is required.",
      });
      return;
    }

    if (newPassword.length < 8 || newPassword.length > 72) {
      res.status(400).json({
        message: "Password must be between 8 and 72 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      res.status(400).json({
        message: "Passwords do not match.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      email: email.trim().toLowerCase(),
    });

    if (!advisor) {
      res.status(400).json({
        message: "Invalid or expired reset token.",
      });
      return;
    }

    if (!advisor.resetTokenHash || !advisor.resetTokenExpires) {
      res.status(400).json({
        message: "Invalid or expired reset token.",
      });
      return;
    }

    if (advisor.resetTokenExpires.getTime() < Date.now()) {
      advisor.resetTokenHash = null;
      advisor.resetTokenExpires = null;

      await advisor.save();

      res.status(400).json({
        message:
          "Reset session has expired. Please request a new password reset.",
      });
      return;
    }

    const providedTokenHash = hashResetToken(resetToken);

    if (!safeEqualHex(providedTokenHash, advisor.resetTokenHash)) {
      res.status(400).json({
        message: "Invalid or expired reset token.",
      });
      return;
    }

    const samePassword = await bcrypt.compare(
      newPassword,
      advisor.passwordHash,
    );

    if (samePassword) {
      res.status(400).json({
        message: "New password must be different from the old password.",
      });
      return;
    }

    advisor.passwordHash = await bcrypt.hash(newPassword, 10);
    advisor.mustChangePassword = false;
    advisor.token_version = (advisor.token_version ?? 0) + 1;
    advisor.resetTokenHash = null;
    advisor.resetTokenExpires = null;
    advisor.resetOtpHash = null;
    advisor.resetOtpExpires = null;
    advisor.resetOtpAttempts = 0;

    await advisor.save();

    res.status(200).json({
      message: "Password reset successfully.",
    });
  } catch (error) {
    console.error("Reset advisor password error:", error);

    res.status(500).json({
      message: "Failed to reset password.",
    });
  }
};
export const getAllAdvisors = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const advisors = await Advisor.find()
      .select(
        "advisor_id name email gender type phone_number location working_hours active",
      )
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      advisors,
    });
  } catch (error) {
    console.error("Get all advisors error:", error);

    res.status(500).json({
      message: "Failed to retrieve advisors.",
    });
  }
};

export const toggleAdvisorActive = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { advisor_id } = req.params;
    const { active } = req.body;

    if (!advisor_id || typeof advisor_id !== "string") {
      res.status(400).json({
        message: "Advisor ID is required.",
      });
      return;
    }

    if (typeof active !== "boolean") {
      res.status(400).json({
        message: "Active must be a boolean value.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      advisor_id: advisor_id.trim(),
    });

    if (!advisor) {
      res.status(404).json({
        message: "Advisor not found.",
      });
      return;
    }

    advisor.active = active;
    if (!active) {
      advisor.token_version = (advisor.token_version ?? 0) + 1;
    }

    await advisor.save();

    res.status(200).json({
      message: `Advisor ${active ? "activated" : "deactivated"} successfully.`,
      advisor: {
        id: advisor._id,
        advisor_id: advisor.advisor_id,
        name: advisor.name,
        email: advisor.email,
        gender: advisor.gender,
        type: advisor.type,
        phone_number: advisor.phone_number,
        location: advisor.location,
        working_hours: advisor.working_hours,
        active: advisor.active,
      },
    });
  } catch (error) {
    console.error("Toggle advisor active error:", error);

    res.status(500).json({
      message: "Failed to update advisor status.",
    });
  }
};

export const deleteAdvisor = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { advisor_id } = req.params;

    if (!advisor_id || typeof advisor_id !== "string") {
      res.status(400).json({
        message: "Advisor ID is required.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      advisor_id: advisor_id.trim(),
    });

    if (!advisor) {
      res.status(404).json({
        message: "Advisor not found.",
      });
      return;
    }

    await Advisor.deleteOne({
      _id: advisor._id,
    });

    res.status(200).json({
      message: "Advisor deleted successfully.",
    });
  } catch (error) {
    console.error("Delete advisor error:", error);

    res.status(500).json({
      message: "Failed to delete advisor.",
    });
  }
};

export const getAdvisorById = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { advisor_id } = req.params;

    if (!advisor_id || typeof advisor_id !== "string") {
      res.status(400).json({
        message: "Advisor ID is required.",
      });
      return;
    }

    const advisor = await Advisor.findOne({
      advisor_id: advisor_id.trim(),
    })
      .select(
        "advisor_id name email gender type phone_number location working_hours active",
      )
      .lean();

    if (!advisor) {
      res.status(404).json({
        message: "Advisor not found.",
      });
      return;
    }

    res.status(200).json({
      advisor,
    });
  } catch (error) {
    console.error("Get advisor error:", error);

    res.status(500).json({
      message: "Failed to retrieve advisor.",
    });
  }
};
export const updateAdvisor = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { advisor_id } = req.params;

    if (!advisor_id || typeof advisor_id !== "string") {
      res.status(400).json({
        message: "Advisor ID is required.",
      });
      return;
    }

    const {
      name,
      email,
      gender,
      type,
      phone_number,
      location,
      working_hours,
      active,
    } = req.body;

    const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

    if (!name || typeof name !== "string" || !name.trim()) {
      res.status(400).json({
        message: "Advisor name is required.",
      });
      return;
    }

    if (!email || typeof email !== "string" || !EMAIL_REGEX.test(email.trim())) {
      res.status(400).json({
        message: "A valid advisor email address is required.",
      });
      return;
    }

    if (!gender || !["male", "female"].includes(gender)) {
      res.status(400).json({
        message: "Advisor gender must be male or female.",
      });
      return;
    }

    if (!type || !["medical", "legal", "psychological"].includes(type)) {
      res.status(400).json({
        message:
          "Advisor type must be medical, legal, or psychological. The RAG AI system replaces the General Advisor role.",
      });
      return;
    }

    if (!phone_number || typeof phone_number !== "string" || !phone_number.trim()) {
      res.status(400).json({
        message: "Phone number is required.",
      });
      return;
    }

    if (!location || typeof location !== "string" || !location.trim()) {
      res.status(400).json({
        message: "Location is required.",
      });
      return;
    }

    if (
      !working_hours ||
      typeof working_hours !== "object" ||
      typeof working_hours.start !== "string" ||
      typeof working_hours.end !== "string" ||
      !TIME_REGEX.test(working_hours.start.trim()) ||
      !TIME_REGEX.test(working_hours.end.trim())
    ) {
      res.status(400).json({
        message: "Valid working hours (HH:MM start and end) are required.",
      });
      return;
    }

    if (working_hours.start.trim() === working_hours.end.trim()) {
      res.status(400).json({
        message: "Working hours start and end times cannot be the same.",
      });
      return;
    }

    const normalizedAdvisorId = advisor_id.trim();
    const normalizedEmail = email.trim().toLowerCase();

    const advisor = await Advisor.findOne({
      advisor_id: normalizedAdvisorId,
    });

    if (!advisor) {
      res.status(404).json({
        message: "Advisor not found.",
      });
      return;
    }

    const existingAdvisor = await Advisor.findOne({
      email: normalizedEmail,
      _id: { $ne: advisor._id },
    });

    if (existingAdvisor) {
      res.status(409).json({
        message: "Another advisor with this email already exists.",
      });
      return;
    }

    advisor.name = name.trim();
    advisor.email = normalizedEmail;
    advisor.gender = gender;
    advisor.type = type;
    advisor.phone_number = phone_number.trim();
    advisor.location = location.trim();
    advisor.working_hours = {
      start: working_hours.start.trim(),
      end: working_hours.end.trim(),
    };
    if (typeof active === "boolean") {
      if (advisor.active && !active) {
        advisor.token_version = (advisor.token_version ?? 0) + 1;
      }
      advisor.active = active;
    }

    await advisor.save();

    res.status(200).json({
      message: "Advisor updated successfully.",
      advisor: {
        id: advisor._id,
        advisor_id: advisor.advisor_id,
        name: advisor.name,
        email: advisor.email,
        gender: advisor.gender,
        type: advisor.type,
        phone_number: advisor.phone_number,
        location: advisor.location,
        working_hours: advisor.working_hours,
        active: advisor.active,
      },
    });
  } catch (error) {
    console.error("Update advisor error:", error);

    res.status(500).json({
      message: "Failed to update advisor.",
    });
  }
};

export const getAvailableAdvisors = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  try {
    const [summary, advisors] = await Promise.all([
      advisorService.getAdvisorAvailabilitySummary(),
      Advisor.find({
        type: { $in: ["medical", "legal", "psychological"] },
        active: true,
      })
        .select("advisor_id name type location working_hours active")
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const items = advisors.map((advisor) => ({
      advisor_id: advisor.advisor_id,
      name: advisor.name,
      type: advisor.type,
      location: advisor.location,
      working_hours: advisor.working_hours ?? null,
      available_now: advisorService.isWithinWorkingHours(
        advisor.working_hours?.start ?? "00:00",
        advisor.working_hours?.end ?? "23:59",
      ),
    }));

    res.status(200).json({
      summary,
      advisors: items,
    });
  } catch (error) {
    console.error("Get available advisors error:", error);
    res.status(500).json({
      message: "Failed to load advisor availability.",
    });
  }
};
