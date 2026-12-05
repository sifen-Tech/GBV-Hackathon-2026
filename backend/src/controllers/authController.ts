import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto";
import { Admin } from "../models/Admin";
import Advisor from "../models/Advisor";
import {
  ConfidentialGender,
  ConfidentialProfile,
  SafeContactMethod,
} from "../models/ConfidentialProfile";
import { Organization } from "../models/Organization";
import { Reviewer } from "../models/Reviewer";
import { Language, Session } from "../models/Session";
import {
  AuthenticatedRequest,
  clearAuthCookie,
  extractAuthToken,
  parseCookies,
  revokeTokenForActor,
  setAuthCookie,
  signAuthToken,
  verifyAndLoadActor,
} from "../middleware/authMiddleware";
import {
  clearSessionCookies,
  SESSION_COOKIE_NAME,
  verifyUserSessionToken,
} from "../middleware/sessionAuthMiddleware";
import {
  clearRateLimitIdentifier,
} from "../middleware/rateLimitMiddleware";
import { cleanupAnonymousSessionOnLogout } from "../services/anonymousCleanupService";
import {
  sendConfidentialResetOtp,
  sendConfidentialVerificationOtp,
  sendPasswordResetOtp,
} from "../services/emailService";
import { getSmsProvider } from "../services/smsService";
import {
  computeBlindIndex,
  decryptNullableString,
  decryptString,
  encryptNullableString,
  encryptString,
} from "../services/crypto/encryptionService";
import {
  decryptConfidentialProfileFields,
  encryptConfidentialDetails,
} from "../services/crypto/recordCryptoService";
import {
  AccountRole,
  createWithUniqueId,
  generateRecoveryCode,
  inferRoleHintFromId,
  isDuplicateKeyError,
  normalizeRecoveryCode,
} from "../utils/idGenerator";

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
const OTP_EXPIRY_MS = 10 * 60 * 1000;
const DUMMY_BCRYPT_HASH =
  "$2a$10$CwTycUXWue0Thq9StjUM0uJ8uT8A1w8tI1kD0T6R0wP1hW6yX5k2S";

const VALID_GENDERS: ConfidentialGender[] = [
  "female",
  "male",
  "non_binary",
  "other",
  "prefer_not_to_say",
];

const VALID_CONTACT_METHODS: SafeContactMethod[] = [
  "none",
  "in_app_only",
  "email",
  "phone",
  "sms",
];

function isValidLanguage(language: unknown): language is Language {
  return (
    language === "am" ||
    language === "om" ||
    language === "ti" ||
    language === "en"
  );
}

function validatePassword(
  password: unknown,
): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof password !== "string" || !password) {
    return { ok: false, message: "Password is required." };
  }
  if (password.length < 8 || password.length > 72) {
    return {
      ok: false,
      message: "Password must be between 8 and 72 characters.",
    };
  }
  return { ok: true, value: password };
}

function hashSha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function generateSixDigitOtp(): string {
  return randomInt(100000, 1000000).toString();
}

function normalizePhone(phone: string): string {
  return phone.trim().replace(/[\s()-]/g, "");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sanitizeProfileResponse(profile: any) {
  return decryptConfidentialProfileFields(profile);
}

// ============================================================================
// REGISTRATION
// ============================================================================

export async function registerAnonymous(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { password, language = "en" } = req.body ?? {};

    if (!isValidLanguage(language)) {
      res.status(400).json({ message: "Invalid language. Use am, om, or en." });
      return;
    }

    const pwCheck = validatePassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ message: pwCheck.message });
      return;
    }

    const recoveryCode = generateRecoveryCode();
    const [password_hash, recovery_code_hash] = await Promise.all([
      bcrypt.hash(pwCheck.value, 10),
      bcrypt.hash(normalizeRecoveryCode(recoveryCode), 10),
    ]);

    const session = await createWithUniqueId(
      "SF",
      async (generatedId) =>
        Session.create({
          safelink_id: generatedId,
          password_hash,
          account_type: "anonymous",
          recovery_code_hash,
          token_version: 0,
          language,
        }),
      "safelink_id",
    );

    const token = signAuthToken({
      id: session.safelink_id,
      role: "survivor",
      token_version: session.token_version,
    });
    setAuthCookie(res, token);

    res.status(201).json({
      message: "Anonymous SafeLink account created.",
      token,
      role: "survivor" as AccountRole,
      recovery_code: recoveryCode,
      session: {
        safelink_id: session.safelink_id,
        account_type: "anonymous",
        language: session.language,
        created_at: session.created_at,
      },
    });
  } catch (error) {
    console.error("Anonymous registration error:", error);
    res.status(500).json({ message: "Failed to create anonymous account." });
  }
}

export async function registerConfidential(
  req: Request,
  res: Response,
): Promise<void> {
  let createdSessionId: string | null = null;
  try {
    const {
      password,
      language = "en",
      preferred_language,
      name = "",
      age = null,
      gender = "prefer_not_to_say",
      phone = null,
      email = null,
      safe_contact_preferences,
    } = req.body ?? {};

    const resolvedLanguage = preferred_language ?? language ?? "en";
    if (!isValidLanguage(resolvedLanguage)) {
      res.status(400).json({ message: "Invalid language. Use am, om, or en." });
      return;
    }

    const pwCheck = validatePassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ message: pwCheck.message });
      return;
    }

    if (typeof gender !== "string" || !VALID_GENDERS.includes(gender as ConfidentialGender)) {
      res.status(400).json({ message: "Invalid gender selection." });
      return;
    }

    let parsedAge: number | null = null;
    if (age !== null && age !== undefined && age !== "") {
      const numericAge = Number(age);
      if (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120) {
        res.status(400).json({ message: "Age must be a whole number between 1 and 120." });
        return;
      }
      parsedAge = numericAge;
    }

    const normalizedEmail =
      typeof email === "string" && email.trim() ? normalizeEmail(email) : null;
    if (normalizedEmail && !isValidEmailFormat(normalizedEmail)) {
      res.status(400).json({ message: "Please enter a valid email address." });
      return;
    }

    const normalizedPhone =
      typeof phone === "string" && phone.trim() ? normalizePhone(phone) : null;
    if (normalizedPhone && normalizedPhone.length < 7) {
      res.status(400).json({ message: "Please enter a valid phone number." });
      return;
    }

    const rawPrefs = safe_contact_preferences ?? {};
    const preferredMethod: SafeContactMethod = VALID_CONTACT_METHODS.includes(
      rawPrefs.preferred_method,
    )
      ? rawPrefs.preferred_method
      : "in_app_only";

    const prefs = {
      preferred_method: preferredMethod,
      safe_to_call: Boolean(rawPrefs.safe_to_call),
      safe_to_leave_message: Boolean(rawPrefs.safe_to_leave_message),
      do_not_contact: Boolean(rawPrefs.do_not_contact),
    };

    const password_hash = await bcrypt.hash(pwCheck.value, 10);

    const session = await createWithUniqueId(
      "SF",
      async (generatedId) =>
        Session.create({
          safelink_id: generatedId,
          password_hash,
          account_type: "confidential",
          recovery_code_hash: null,
          token_version: 0,
          language: resolvedLanguage,
        }),
      "safelink_id",
    );
    createdSessionId = session.safelink_id;

    const cleanName = typeof name === "string" ? name.trim().slice(0, 120) : "";
    const encryptedDetails = encryptConfidentialDetails(
      {
        age: parsedAge,
        gender: gender as ConfidentialGender,
        safe_contact_preferences: prefs,
      },
      session.safelink_id,
    );

    const profile = await ConfidentialProfile.create({
      safelink_id: session.safelink_id,
      name: cleanName ? encryptString(cleanName, session.safelink_id) : "",
      age: null,
      gender: "prefer_not_to_say",
      phone: encryptNullableString(normalizedPhone, session.safelink_id),
      phone_hash: normalizedPhone ? computeBlindIndex(normalizedPhone) : null,
      phone_verified: false,
      email: encryptNullableString(normalizedEmail, session.safelink_id),
      email_hash: normalizedEmail ? computeBlindIndex(normalizedEmail) : null,
      email_verified: false,
      preferred_language: resolvedLanguage,
      safe_contact_preferences: {
        preferred_method: "in_app_only",
        safe_to_call: false,
        safe_to_leave_message: false,
        do_not_contact: false,
      },
      encrypted_details: encryptedDetails,
      encryption_version: encryptedDetails.v,
    });

    const token = signAuthToken({
      id: session.safelink_id,
      role: "survivor",
      token_version: session.token_version,
    });
    setAuthCookie(res, token);

    res.status(201).json({
      message: "Confidential SafeLink account created.",
      token,
      role: "survivor" as AccountRole,
      session: {
        safelink_id: session.safelink_id,
        account_type: "confidential",
        language: session.language,
        created_at: session.created_at,
      },
      profile: sanitizeProfileResponse(profile),
    });
  } catch (error) {
    if (createdSessionId) {
      await Session.deleteOne({ safelink_id: createdSessionId }).catch(() => {});
    }

    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "This email or phone number is already associated with another account.",
      });
      return;
    }

    console.error("Confidential registration error:", error);
    res.status(500).json({ message: "Failed to create confidential account." });
  }
}

// ============================================================================
// CONFIDENTIAL PROFILE & CONTACT VERIFICATION (SURVIVOR ONLY)
// ============================================================================

export async function getConfidentialProfile(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const session = await Session.findOne({ safelink_id: safelinkId })
      .select("safelink_id account_type language created_at")
      .lean();
    if (!session) {
      res.status(404).json({ message: "Account not found." });
      return;
    }

    const profile = await ConfidentialProfile.findOne({
      safelink_id: safelinkId,
    }).lean();

    res.status(200).json({
      account_type: session.account_type ?? "anonymous",
      profile: profile ? sanitizeProfileResponse(profile) : null,
    });
  } catch (error) {
    console.error("Get confidential profile error:", error);
    res.status(500).json({ message: "Failed to load profile." });
  }
}

export async function updateConfidentialProfile(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const session = await Session.findOne({ safelink_id: safelinkId });
    if (!session || session.account_type !== "confidential") {
      res.status(404).json({ message: "Confidential profile not available." });
      return;
    }

    const profile = await ConfidentialProfile.findOne({ safelink_id: safelinkId });
    if (!profile) {
      res.status(404).json({ message: "Confidential profile not found." });
      return;
    }

    const { name, age, gender, phone, email, preferred_language, safe_contact_preferences } =
      req.body ?? {};
    const decrypted = decryptConfidentialProfileFields(profile);
    let nextAge = decrypted.age;
    let nextGender = decrypted.gender;
    let nextPrefs = { ...decrypted.safe_contact_preferences };

    if (typeof name === "string") {
      const cleanName = name.trim().slice(0, 120);
      profile.name = cleanName ? encryptString(cleanName, safelinkId) : "";
    }

    if (age !== undefined) {
      if (age === null || age === "") {
        nextAge = null;
      } else {
        const numericAge = Number(age);
        if (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120) {
          res.status(400).json({ message: "Age must be between 1 and 120." });
          return;
        }
        nextAge = numericAge;
      }
    }

    if (gender !== undefined) {
      if (typeof gender !== "string" || !VALID_GENDERS.includes(gender as ConfidentialGender)) {
        res.status(400).json({ message: "Invalid gender selection." });
        return;
      }
      nextGender = gender as ConfidentialGender;
    }

    if (email !== undefined) {
      const normalizedEmail =
        typeof email === "string" && email.trim() ? normalizeEmail(email) : null;
      if (normalizedEmail && !isValidEmailFormat(normalizedEmail)) {
        res.status(400).json({ message: "Please enter a valid email address." });
        return;
      }
      if (normalizedEmail !== decrypted.email) {
        profile.email = encryptNullableString(normalizedEmail, safelinkId);
        profile.email_hash = normalizedEmail
          ? computeBlindIndex(normalizedEmail)
          : null;
        profile.email_verified = false;
      }
    }

    if (phone !== undefined) {
      const normalizedPhone =
        typeof phone === "string" && phone.trim() ? normalizePhone(phone) : null;
      if (normalizedPhone && normalizedPhone.length < 7) {
        res.status(400).json({ message: "Please enter a valid phone number." });
        return;
      }
      if (normalizedPhone !== decrypted.phone) {
        profile.phone = encryptNullableString(normalizedPhone, safelinkId);
        profile.phone_hash = normalizedPhone
          ? computeBlindIndex(normalizedPhone)
          : null;
        profile.phone_verified = false;
      }
    }

    if (preferred_language !== undefined) {
      if (!isValidLanguage(preferred_language)) {
        res.status(400).json({ message: "Invalid language." });
        return;
      }
      profile.preferred_language = preferred_language;
      session.language = preferred_language;
      await session.save();
    }

    if (safe_contact_preferences && typeof safe_contact_preferences === "object") {
      const nextMethod = safe_contact_preferences.preferred_method;
      if (nextMethod !== undefined && !VALID_CONTACT_METHODS.includes(nextMethod)) {
        res.status(400).json({ message: "Invalid safe contact method." });
        return;
      }
      nextPrefs = {
        preferred_method: nextMethod ?? nextPrefs.preferred_method,
        safe_to_call:
          safe_contact_preferences.safe_to_call !== undefined
            ? Boolean(safe_contact_preferences.safe_to_call)
            : nextPrefs.safe_to_call,
        safe_to_leave_message:
          safe_contact_preferences.safe_to_leave_message !== undefined
            ? Boolean(safe_contact_preferences.safe_to_leave_message)
            : nextPrefs.safe_to_leave_message,
        do_not_contact:
          safe_contact_preferences.do_not_contact !== undefined
            ? Boolean(safe_contact_preferences.do_not_contact)
            : nextPrefs.do_not_contact,
      };
    }

    const encryptedDetails = encryptConfidentialDetails(
      {
        age: nextAge,
        gender: nextGender,
        safe_contact_preferences: nextPrefs,
      },
      safelinkId,
    );
    profile.age = null;
    profile.gender = "prefer_not_to_say";
    profile.safe_contact_preferences = {
      preferred_method: "in_app_only",
      safe_to_call: false,
      safe_to_leave_message: false,
      do_not_contact: false,
    };
    profile.encrypted_details = encryptedDetails;
    profile.encryption_version = encryptedDetails.v;

    await profile.save();

    res.status(200).json({
      message: "Profile updated successfully.",
      profile: sanitizeProfileResponse(profile),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "This email or phone number is already in use.",
      });
      return;
    }
    console.error("Update confidential profile error:", error);
    res.status(500).json({ message: "Failed to update profile." });
  }
}

export async function sendConfidentialVerification(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const { channel, value } = req.body ?? {};
    if (channel !== "email" && channel !== "phone") {
      res.status(400).json({ message: "Channel must be email or phone." });
      return;
    }

    const profile = await ConfidentialProfile.findOne({ safelink_id: safelinkId });
    if (!profile) {
      res.status(404).json({ message: "Confidential profile not found." });
      return;
    }

    const decrypted = decryptConfidentialProfileFields(profile);
    let nextEmail = decrypted.email;
    let nextPhone = decrypted.phone;

    if (typeof value === "string" && value.trim()) {
      if (channel === "email") {
        const normalized = normalizeEmail(value);
        if (!isValidEmailFormat(normalized)) {
          res.status(400).json({ message: "Please enter a valid email address." });
          return;
        }
        if (decrypted.email !== normalized) {
          profile.email = encryptString(normalized, safelinkId);
          profile.email_hash = computeBlindIndex(normalized);
          profile.email_verified = false;
          nextEmail = normalized;
        }
      } else {
        const normalized = normalizePhone(value);
        if (normalized.length < 7) {
          res.status(400).json({ message: "Please enter a valid phone number." });
          return;
        }
        if (decrypted.phone !== normalized) {
          profile.phone = encryptString(normalized, safelinkId);
          profile.phone_hash = computeBlindIndex(normalized);
          profile.phone_verified = false;
          nextPhone = normalized;
        }
      }
    }

    const target = channel === "email" ? nextEmail : nextPhone;
    if (!target) {
      res.status(400).json({
        message: `Please provide a ${channel} before requesting a verification code.`,
      });
      return;
    }

    const code = generateSixDigitOtp();
    profile.verification_channel = channel;
    profile.verification_code_hash = await bcrypt.hash(code, 10);
    profile.verification_code_expires = new Date(Date.now() + OTP_EXPIRY_MS);
    profile.verification_attempts = 0;

    await profile.save();

    if (channel === "email") {
      await sendConfidentialVerificationOtp(target, code);
    } else {
      await getSmsProvider().sendVerificationCode(target, code);
    }

    res.status(200).json({
      message: `Verification code sent via ${channel}.`,
      profile: sanitizeProfileResponse(profile),
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "This email or phone number is already in use.",
      });
      return;
    }
    console.error("Send confidential verification error:", error);
    res.status(500).json({ message: "Failed to send verification code." });
  }
}

export async function verifyConfidentialContact(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const { channel, code } = req.body ?? {};
    if (channel !== "email" && channel !== "phone") {
      res.status(400).json({ message: "Channel must be email or phone." });
      return;
    }
    if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
      res.status(400).json({ message: "Verification code must be 6 digits." });
      return;
    }

    const profile = await ConfidentialProfile.findOne({ safelink_id: safelinkId });
    if (!profile) {
      res.status(404).json({ message: "Confidential profile not found." });
      return;
    }

    if (
      profile.verification_channel !== channel ||
      !profile.verification_code_hash ||
      !profile.verification_code_expires
    ) {
      res.status(400).json({ message: "Invalid or expired verification code." });
      return;
    }

    if (profile.verification_code_expires.getTime() < Date.now()) {
      profile.verification_channel = null;
      profile.verification_code_hash = null;
      profile.verification_code_expires = null;
      profile.verification_attempts = 0;
      await profile.save();
      res.status(400).json({ message: "Verification code has expired. Please request a new code." });
      return;
    }

    if (profile.verification_attempts >= MAX_FAILED_ATTEMPTS) {
      res.status(429).json({
        message: "Too many verification attempts. Please request a new code.",
      });
      return;
    }

    const match = await bcrypt.compare(code.trim(), profile.verification_code_hash);
    if (!match) {
      profile.verification_attempts += 1;
      await profile.save();
      res.status(400).json({ message: "Invalid or expired verification code." });
      return;
    }

    if (channel === "email") {
      profile.email_verified = true;
    } else {
      profile.phone_verified = true;
    }

    profile.verification_channel = null;
    profile.verification_code_hash = null;
    profile.verification_code_expires = null;
    profile.verification_attempts = 0;

    await profile.save();

    res.status(200).json({
      message: `${channel === "email" ? "Email" : "Phone"} verified successfully.`,
      profile: sanitizeProfileResponse(profile),
    });
  } catch (error) {
    console.error("Verify confidential contact error:", error);
    res.status(500).json({ message: "Failed to verify contact." });
  }
}

// ============================================================================
// UNIFIED LOGIN, LOGOUT, ME, CHANGE PASSWORD
// ============================================================================

const GENERIC_LOGIN_ERROR = "ID or password is incorrect.";

type FoundAccount =
  | { role: "survivor"; doc: any }
  | { role: "advisor"; doc: any }
  | { role: "admin"; doc: any }
  | { role: "reviewer"; doc: any }
  | { role: "organization"; doc: any };

async function findAccountById(rawId: string): Promise<FoundAccount | null> {
  const trimmed = rawId.trim();
  const hint = inferRoleHintFromId(trimmed);

  // Use prefix hint as a fast path, then fall back cleanly so legacy IDs always resolve.
  if (hint === "survivor") {
    const doc = await Session.findOne({ safelink_id: trimmed });
    if (doc) return { role: "survivor", doc };
  } else if (hint === "advisor") {
    const doc = await Advisor.findOne({ advisor_id: trimmed });
    if (doc) return { role: "advisor", doc };
  } else if (hint === "admin") {
    const doc = await Admin.findOne({ admin_id: trimmed });
    if (doc) return { role: "admin", doc };
  } else if (hint === "reviewer") {
    const doc = await Reviewer.findOne({ reviewer_id: trimmed });
    if (doc) return { role: "reviewer", doc };
  } else if (hint === "organization") {
    const doc = await Organization.findOne({ org_id: trimmed });
    if (doc) return { role: "organization", doc };
  }

  // Fallback for legacy IDs whose text didn't match a modern prefix (e.g. custom legacy admin_id).
  const [adminDoc, advisorDoc, reviewerDoc, orgDoc, sessionDoc] = await Promise.all([
    hint === "admin" ? null : Admin.findOne({ admin_id: trimmed }),
    hint === "advisor" ? null : Advisor.findOne({ advisor_id: trimmed }),
    hint === "reviewer" ? null : Reviewer.findOne({ reviewer_id: trimmed }),
    hint === "organization" ? null : Organization.findOne({ org_id: trimmed }),
    hint === "survivor" ? null : Session.findOne({ safelink_id: trimmed }),
  ]);

  if (adminDoc) return { role: "admin", doc: adminDoc };
  if (advisorDoc) return { role: "advisor", doc: advisorDoc };
  if (reviewerDoc) return { role: "reviewer", doc: reviewerDoc };
  if (orgDoc) return { role: "organization", doc: orgDoc };
  if (sessionDoc) return { role: "survivor", doc: sessionDoc };
  return null;
}

export async function unifiedLogin(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body ?? {};
    const rawId =
      body.id ??
      body.safelink_id ??
      body.advisor_id ??
      body.admin_id ??
      body.reviewer_id ??
      body.org_id;
    const password = body.password;

    if (typeof rawId !== "string" || !rawId.trim()) {
      res.status(401).json({ message: GENERIC_LOGIN_ERROR });
      return;
    }

    const loginId = rawId.trim();
    const found = await findAccountById(loginId);

    if (!found) {
      await bcrypt.compare(typeof password === "string" ? password : "", DUMMY_BCRYPT_HASH);
      res.status(401).json({ message: GENERIC_LOGIN_ERROR });
      return;
    }

    const { role, doc } = found;

    if (doc.lockout_until && new Date(doc.lockout_until).getTime() > Date.now()) {
      res.status(429).json({
        message: "Too many failed attempts. Please wait a few minutes and try again.",
      });
      return;
    }

    // Legacy survivor sessions created before passwords were required may have password_hash === null.
    const isLegacyPasswordless =
      role === "survivor" && !doc.password_hash && !doc.account_type;

    if (!isLegacyPasswordless) {
      if (typeof password !== "string" || !password) {
        await bcrypt.compare("", DUMMY_BCRYPT_HASH);
        res.status(401).json({ message: GENERIC_LOGIN_ERROR });
        return;
      }

      const storedHash =
        role === "survivor" || role === "admin" || role === "organization"
          ? doc.password_hash
          : doc.passwordHash;

      const passwordMatches = storedHash
        ? await bcrypt.compare(password, storedHash)
        : false;

      if (!passwordMatches) {
        doc.failed_login_attempts = (doc.failed_login_attempts ?? 0) + 1;
        if (doc.failed_login_attempts >= MAX_FAILED_ATTEMPTS) {
          doc.lockout_until = new Date(Date.now() + LOCKOUT_DURATION_MS);
          doc.failed_login_attempts = 0;
        }
        await doc.save();
        res.status(401).json({ message: GENERIC_LOGIN_ERROR });
        return;
      }
    }

    if (
      (role === "advisor" || role === "reviewer" || role === "organization") &&
      !doc.active
    ) {
      res.status(401).json({ message: GENERIC_LOGIN_ERROR });
      return;
    }

    if (doc.failed_login_attempts || doc.lockout_until) {
      doc.failed_login_attempts = 0;
      doc.lockout_until = null;
      await doc.save();
    }

    clearRateLimitIdentifier("login", loginId);

    const accountId =
      role === "survivor"
        ? doc.safelink_id
        : role === "advisor"
          ? doc.advisor_id
          : role === "admin"
            ? doc.admin_id
            : role === "organization"
              ? doc.org_id
              : doc.reviewer_id;

    const tokenVersion = doc.token_version ?? 0;
    const token = signAuthToken({
      id: accountId,
      role,
      token_version: tokenVersion,
    });
    setAuthCookie(res, token);

    if (role === "survivor") {
      res.status(200).json({
        message: "Login successful.",
        token,
        role: "survivor",
        id: accountId,
        mustChangePassword: false,
        session: {
          safelink_id: doc.safelink_id,
          account_type: doc.account_type ?? "anonymous",
          language: doc.language,
          created_at: doc.created_at,
        },
      });
      return;
    }

    if (role === "advisor") {
      res.status(200).json({
        message: "Login successful.",
        token,
        role: "advisor",
        id: accountId,
        mustChangePassword: Boolean(doc.mustChangePassword),
        advisor: {
          advisor_id: doc.advisor_id,
          name: doc.name,
          email: doc.email,
          gender: doc.gender,
          type: doc.type,
          phone_number: doc.phone_number,
          location: doc.location,
          working_hours: doc.working_hours,
          active: doc.active,
          mustChangePassword: Boolean(doc.mustChangePassword),
        },
      });
      return;
    }

    if (role === "admin") {
      res.status(200).json({
        message: "Login successful.",
        token,
        role: "admin",
        id: accountId,
        mustChangePassword: Boolean(doc.mustChangePassword),
        admin: {
          admin_id: doc.admin_id,
          name: doc.name ?? "Administrator",
          email: doc.email ?? null,
          mustChangePassword: Boolean(doc.mustChangePassword),
        },
      });
      return;
    }

    if (role === "organization") {
      res.status(200).json({
        message: "Login successful.",
        token,
        role: "organization",
        id: accountId,
        mustChangePassword: false,
        organization: {
          org_id: doc.org_id,
          name: doc.name,
          type: doc.type,
          email_verified: Boolean(doc.email_verified),
          active: Boolean(doc.active),
        },
      });
      return;
    }

    res.status(200).json({
      message: "Login successful.",
      token,
      role: "reviewer",
      id: accountId,
      mustChangePassword: Boolean(doc.mustChangePassword),
      reviewer: {
        reviewer_id: doc.reviewer_id,
        name: doc.name,
        email: doc.email,
        active: doc.active,
        mustChangePassword: Boolean(doc.mustChangePassword),
      },
    });
  } catch (error) {
    console.error("Unified login error:", error);
    res.status(500).json({ message: "Login failed. Please try again." });
  }
}

export async function unifiedLogout(req: Request, res: Response): Promise<void> {
  try {
    const token = extractAuthToken(req);
    if (token) {
      const actor = await verifyAndLoadActor(token);
      if (actor) {
        if (actor.role === "survivor") {
          await cleanupAnonymousSessionOnLogout(actor.id);
        }
        await revokeTokenForActor(actor.role, actor.id);
      }
    } else {
      const cookies = parseCookies(req.headers.cookie);
      const legacyToken = cookies[SESSION_COOKIE_NAME];
      if (legacyToken) {
        const result = await verifyUserSessionToken(legacyToken);
        if (result.payload?.safelink_id) {
          await cleanupAnonymousSessionOnLogout(result.payload.safelink_id);
          await revokeTokenForActor("survivor", result.payload.safelink_id);
        }
      }
    }
    clearAuthCookie(res);
    clearSessionCookies(res);
    res.status(200).json({ message: "Logged out successfully." });
  } catch (error) {
    clearAuthCookie(res);
    clearSessionCookies(res);
    console.error("Unified logout error:", error);
    res.status(500).json({ message: "Failed to log out." });
  }
}

export async function getCurrentAccount(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    if (auth.role === "survivor") {
      const session = await Session.findOne({ safelink_id: auth.id })
        .select("safelink_id account_type language created_at")
        .lean();
      if (!session) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      res.status(200).json({
        id: session.safelink_id,
        role: "survivor",
        mustChangePassword: false,
        session: {
          safelink_id: session.safelink_id,
          account_type: session.account_type ?? "anonymous",
          language: session.language,
          created_at: session.created_at,
        },
      });
      return;
    }

    if (auth.role === "advisor") {
      const advisor = await Advisor.findOne({ advisor_id: auth.id })
        .select(
          "advisor_id name email gender type phone_number location working_hours active mustChangePassword",
        )
        .lean();
      if (!advisor) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      res.status(200).json({
        id: advisor.advisor_id,
        role: "advisor",
        mustChangePassword: Boolean(advisor.mustChangePassword),
        advisor,
      });
      return;
    }

    if (auth.role === "admin") {
      const admin = await Admin.findOne({ admin_id: auth.id })
        .select("admin_id name email mustChangePassword created_at")
        .lean();
      if (!admin) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      res.status(200).json({
        id: admin.admin_id,
        role: "admin",
        mustChangePassword: Boolean(admin.mustChangePassword),
        admin,
      });
      return;
    }

    if (auth.role === "organization") {
      const org = await Organization.findOne({ org_id: auth.id })
        .select("org_id name type email_verified active created_at")
        .lean();
      if (!org) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      res.status(200).json({
        id: org.org_id,
        role: "organization",
        mustChangePassword: false,
        organization: org,
      });
      return;
    }

    const reviewer = await Reviewer.findOne({ reviewer_id: auth.id })
      .select("reviewer_id name email active mustChangePassword")
      .lean();
    if (!reviewer) {
      res.status(404).json({ message: "Account not found." });
      return;
    }
    res.status(200).json({
      id: reviewer.reviewer_id,
      role: "reviewer",
      mustChangePassword: Boolean(reviewer.mustChangePassword),
      reviewer,
    });
  } catch (error) {
    console.error("Get current account error:", error);
    res.status(500).json({ message: "Failed to load account details." });
  }
}

export async function changeAuthenticatedPassword(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const auth = req.auth;
    if (!auth) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const { newPassword, confirmPassword } = req.body ?? {};
    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ message: pwCheck.message });
      return;
    }

    if (typeof confirmPassword !== "string" || pwCheck.value !== confirmPassword) {
      res.status(400).json({ message: "Passwords do not match." });
      return;
    }

    const newHash = await bcrypt.hash(pwCheck.value, 10);
    let nextTokenVersion = 0;

    if (auth.role === "survivor") {
      const doc = await Session.findOne({ safelink_id: auth.id });
      if (!doc) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      if (doc.password_hash && (await bcrypt.compare(pwCheck.value, doc.password_hash))) {
        res.status(400).json({ message: "New password must be different from the current password." });
        return;
      }
      doc.password_hash = newHash;
      doc.token_version = (doc.token_version ?? 0) + 1;
      nextTokenVersion = doc.token_version;
      await doc.save();
    } else if (auth.role === "advisor") {
      const doc = await Advisor.findOne({ advisor_id: auth.id });
      if (!doc || !doc.active) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      if (await bcrypt.compare(pwCheck.value, doc.passwordHash)) {
        res.status(400).json({ message: "New password must be different from the current password." });
        return;
      }
      doc.passwordHash = newHash;
      doc.mustChangePassword = false;
      doc.token_version = (doc.token_version ?? 0) + 1;
      nextTokenVersion = doc.token_version;
      await doc.save();
    } else if (auth.role === "admin") {
      const doc = await Admin.findOne({ admin_id: auth.id });
      if (!doc) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      if (await bcrypt.compare(pwCheck.value, doc.password_hash)) {
        res.status(400).json({ message: "New password must be different from the current password." });
        return;
      }
      doc.password_hash = newHash;
      doc.mustChangePassword = false;
      doc.token_version = (doc.token_version ?? 0) + 1;
      nextTokenVersion = doc.token_version;
      await doc.save();
    } else if (auth.role === "reviewer") {
      const doc = await Reviewer.findOne({ reviewer_id: auth.id });
      if (!doc || !doc.active) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      if (await bcrypt.compare(pwCheck.value, doc.passwordHash)) {
        res.status(400).json({ message: "New password must be different from the current password." });
        return;
      }
      doc.passwordHash = newHash;
      doc.mustChangePassword = false;
      doc.token_version = (doc.token_version ?? 0) + 1;
      nextTokenVersion = doc.token_version;
      await doc.save();
    } else if (auth.role === "organization") {
      const doc = await Organization.findOne({ org_id: auth.id });
      if (!doc || !doc.active) {
        res.status(404).json({ message: "Account not found." });
        return;
      }
      if (await bcrypt.compare(pwCheck.value, doc.password_hash)) {
        res.status(400).json({ message: "New password must be different from the current password." });
        return;
      }
      doc.password_hash = newHash;
      doc.mustChangePassword = false;
      doc.token_version = (doc.token_version ?? 0) + 1;
      nextTokenVersion = doc.token_version;
      await doc.save();
    }

    const token = signAuthToken({
      id: auth.id,
      role: auth.role,
      token_version: nextTokenVersion,
    });
    setAuthCookie(res, token);

    res.status(200).json({
      message: "Password changed successfully.",
      token,
    });
  } catch (error) {
    console.error("Change password error:", error);
    res.status(500).json({ message: "Failed to change password." });
  }
}

// ============================================================================
// FORGOT PASSWORD — ANONYMOUS (RECOVERY CODE)
// ============================================================================

export async function resetAnonymousWithRecoveryCode(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { id, recoveryCode, newPassword, confirmPassword } = req.body ?? {};

    if (typeof id !== "string" || !id.trim()) {
      res.status(400).json({ message: "Account ID is required." });
      return;
    }

    if (typeof recoveryCode !== "string" || !recoveryCode.trim()) {
      res.status(400).json({ message: "Recovery code is required." });
      return;
    }

    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ message: pwCheck.message });
      return;
    }

    if (typeof confirmPassword !== "string" || pwCheck.value !== confirmPassword) {
      res.status(400).json({ message: "Passwords do not match." });
      return;
    }

    const session = await Session.findOne({ safelink_id: id.trim() });
    if (!session || !session.recovery_code_hash) {
      await bcrypt.compare(normalizeRecoveryCode(recoveryCode), DUMMY_BCRYPT_HASH);
      res.status(401).json({ message: "Invalid ID or recovery code." });
      return;
    }

    if (
      session.recovery_lockout_until &&
      session.recovery_lockout_until.getTime() > Date.now()
    ) {
      res.status(429).json({
        message: "Too many failed recovery attempts. Please try again later.",
      });
      return;
    }

    const normalizedCode = normalizeRecoveryCode(recoveryCode);
    const codeMatch = await bcrypt.compare(
      normalizedCode,
      session.recovery_code_hash,
    );

    if (!codeMatch) {
      session.failed_recovery_attempts =
        (session.failed_recovery_attempts ?? 0) + 1;
      if (session.failed_recovery_attempts >= MAX_FAILED_ATTEMPTS) {
        session.recovery_lockout_until = new Date(
          Date.now() + LOCKOUT_DURATION_MS,
        );
        session.failed_recovery_attempts = 0;
      }
      await session.save();
      res.status(401).json({ message: "Invalid ID or recovery code." });
      return;
    }

    const newRecoveryCode = generateRecoveryCode();
    const [newPasswordHash, newRecoveryHash] = await Promise.all([
      bcrypt.hash(pwCheck.value, 10),
      bcrypt.hash(normalizeRecoveryCode(newRecoveryCode), 10),
    ]);

    session.password_hash = newPasswordHash;
    session.recovery_code_hash = newRecoveryHash;
    session.failed_recovery_attempts = 0;
    session.recovery_lockout_until = null;
    session.failed_login_attempts = 0;
    session.lockout_until = null;
    session.token_version = (session.token_version ?? 0) + 1;

    await session.save();

    clearRateLimitIdentifier("recovery-anonymous", id.trim());

    res.status(200).json({
      message: "Password reset successfully. Save your new recovery code.",
      recovery_code: newRecoveryCode,
    });
  } catch (error) {
    console.error("Anonymous recovery error:", error);
    res.status(500).json({ message: "Failed to reset password." });
  }
}

// ============================================================================
// FORGOT PASSWORD — CONFIDENTIAL (VERIFIED EMAIL OR PHONE)
// ============================================================================

const GENERIC_CONFIDENTIAL_RESET_MSG =
  "If a verified account matches that contact, a verification code has been sent.";

export async function requestConfidentialReset(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { channel, identifier } = req.body ?? {};
    if (channel !== "email" && channel !== "phone") {
      res.status(400).json({ message: "Channel must be email or phone." });
      return;
    }
    if (typeof identifier !== "string" || !identifier.trim()) {
      res.status(400).json({ message: "Contact value is required." });
      return;
    }

    const query =
      channel === "email"
        ? {
            email_verified: true,
            $or: [
              { email_hash: computeBlindIndex(normalizeEmail(identifier)) },
              { email: normalizeEmail(identifier) },
            ],
          }
        : {
            phone_verified: true,
            $or: [
              { phone_hash: computeBlindIndex(normalizePhone(identifier)) },
              { phone: normalizePhone(identifier) },
            ],
          };

    const profile = await ConfidentialProfile.findOne(query);
    if (!profile) {
      res.status(200).json({ message: GENERIC_CONFIDENTIAL_RESET_MSG });
      return;
    }

    const decryptedContact = decryptConfidentialProfileFields(profile);
    const otp = generateSixDigitOtp();
    profile.reset_channel = channel;
    profile.reset_code_hash = await bcrypt.hash(otp, 10);
    profile.reset_code_expires = new Date(Date.now() + OTP_EXPIRY_MS);
    profile.reset_attempts = 0;
    profile.reset_token_hash = null;
    profile.reset_token_expires = null;

    await profile.save();

    try {
      if (channel === "email" && decryptedContact.email) {
        await sendConfidentialResetOtp(decryptedContact.email, otp);
      } else if (channel === "phone" && decryptedContact.phone) {
        await getSmsProvider().sendVerificationCode(decryptedContact.phone, otp);
      }
    } catch (deliveryError) {
      console.error("Confidential reset code delivery error:", deliveryError);
      profile.reset_channel = null;
      profile.reset_code_hash = null;
      profile.reset_code_expires = null;
      profile.reset_attempts = 0;
      await profile.save();
      res.status(500).json({ message: "Failed to send verification code." });
      return;
    }

    res.status(200).json({ message: GENERIC_CONFIDENTIAL_RESET_MSG });
  } catch (error) {
    console.error("Request confidential reset error:", error);
    res.status(500).json({ message: "Failed to process password reset request." });
  }
}

export async function verifyConfidentialResetOtp(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { channel, identifier, code } = req.body ?? {};
    if (channel !== "email" && channel !== "phone") {
      res.status(400).json({ message: "Channel must be email or phone." });
      return;
    }
    if (typeof identifier !== "string" || !identifier.trim()) {
      res.status(400).json({ message: "Contact value is required." });
      return;
    }
    if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
      res.status(400).json({ message: "Verification code must be 6 digits." });
      return;
    }

    const query =
      channel === "email"
        ? {
            email_verified: true,
            $or: [
              { email_hash: computeBlindIndex(normalizeEmail(identifier)) },
              { email: normalizeEmail(identifier) },
            ],
          }
        : {
            phone_verified: true,
            $or: [
              { phone_hash: computeBlindIndex(normalizePhone(identifier)) },
              { phone: normalizePhone(identifier) },
            ],
          };

    const profile = await ConfidentialProfile.findOne(query);
    if (
      !profile ||
      profile.reset_channel !== channel ||
      !profile.reset_code_hash ||
      !profile.reset_code_expires
    ) {
      await bcrypt.compare(code.trim(), DUMMY_BCRYPT_HASH);
      res.status(400).json({ message: "Invalid or expired verification code." });
      return;
    }

    if (profile.reset_code_expires.getTime() < Date.now()) {
      profile.reset_channel = null;
      profile.reset_code_hash = null;
      profile.reset_code_expires = null;
      profile.reset_attempts = 0;
      await profile.save();
      res.status(400).json({ message: "Verification code has expired. Please request a new code." });
      return;
    }

    if (profile.reset_attempts >= MAX_FAILED_ATTEMPTS) {
      res.status(429).json({
        message: "Too many incorrect attempts. Please request a new code.",
      });
      return;
    }

    const match = await bcrypt.compare(code.trim(), profile.reset_code_hash);
    if (!match) {
      profile.reset_attempts += 1;
      await profile.save();
      res.status(400).json({ message: "Invalid or expired verification code." });
      return;
    }

    const resetToken = randomBytes(32).toString("hex");
    profile.reset_token_hash = hashSha256(resetToken);
    profile.reset_token_expires = new Date(Date.now() + OTP_EXPIRY_MS);
    profile.reset_code_hash = null;
    profile.reset_code_expires = null;
    profile.reset_attempts = 0;

    await profile.save();

    res.status(200).json({
      message: "Verification code confirmed.",
      resetToken,
    });
  } catch (error) {
    console.error("Verify confidential reset OTP error:", error);
    res.status(500).json({ message: "Failed to verify code." });
  }
}

export async function resetConfidentialPassword(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { channel, identifier, resetToken, newPassword, confirmPassword } =
      req.body ?? {};
    if (channel !== "email" && channel !== "phone") {
      res.status(400).json({ message: "Channel must be email or phone." });
      return;
    }
    if (typeof identifier !== "string" || !identifier.trim()) {
      res.status(400).json({ message: "Contact value is required." });
      return;
    }
    if (typeof resetToken !== "string" || !resetToken.trim()) {
      res.status(400).json({ message: "Reset token is required." });
      return;
    }

    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ message: pwCheck.message });
      return;
    }
    if (typeof confirmPassword !== "string" || pwCheck.value !== confirmPassword) {
      res.status(400).json({ message: "Passwords do not match." });
      return;
    }

    const query =
      channel === "email"
        ? {
            email_verified: true,
            $or: [
              { email_hash: computeBlindIndex(normalizeEmail(identifier)) },
              { email: normalizeEmail(identifier) },
            ],
          }
        : {
            phone_verified: true,
            $or: [
              { phone_hash: computeBlindIndex(normalizePhone(identifier)) },
              { phone: normalizePhone(identifier) },
            ],
          };

    const profile = await ConfidentialProfile.findOne(query);
    if (
      !profile ||
      !profile.reset_token_hash ||
      !profile.reset_token_expires ||
      profile.reset_token_expires.getTime() < Date.now()
    ) {
      res.status(400).json({ message: "Invalid or expired reset session." });
      return;
    }

    const providedHash = hashSha256(resetToken.trim());
    if (!safeEqualHex(providedHash, profile.reset_token_hash)) {
      res.status(400).json({ message: "Invalid or expired reset session." });
      return;
    }

    const session = await Session.findOne({ safelink_id: profile.safelink_id });
    if (!session) {
      res.status(400).json({ message: "Invalid or expired reset session." });
      return;
    }

    session.password_hash = await bcrypt.hash(pwCheck.value, 10);
    session.token_version = (session.token_version ?? 0) + 1;
    session.failed_login_attempts = 0;
    session.lockout_until = null;
    await session.save();

    profile.reset_channel = null;
    profile.reset_token_hash = null;
    profile.reset_token_expires = null;
    profile.reset_code_hash = null;
    profile.reset_code_expires = null;
    profile.reset_attempts = 0;
    await profile.save();

    res.status(200).json({ message: "Password reset successfully." });
  } catch (error) {
    console.error("Reset confidential password error:", error);
    res.status(500).json({ message: "Failed to reset password." });
  }
}

// ============================================================================
// FORGOT PASSWORD — PROFESSIONAL (ADVISOR, ADMIN, REVIEWER)
// ============================================================================

const GENERIC_PROFESSIONAL_RESET_MSG =
  "If a professional account exists with this email, a verification code has been sent.";

type ProfessionalMatch =
  | { role: "advisor"; doc: any; label: string; recipientName: string }
  | { role: "admin"; doc: any; label: string; recipientName: string }
  | { role: "reviewer"; doc: any; label: string; recipientName: string }
  | { role: "organization"; doc: any; label: string; recipientName: string };

async function findProfessionalByEmail(
  normalizedEmail: string,
): Promise<ProfessionalMatch | null> {
  const emailHash = computeBlindIndex(normalizedEmail);
  const [advisor, admin, reviewer, org] = await Promise.all([
    Advisor.findOne({ email: normalizedEmail }),
    Admin.findOne({ email: normalizedEmail }),
    Reviewer.findOne({ email: normalizedEmail }),
    Organization.findOne({ contact_email_hash: emailHash }),
  ]);

  if (advisor) {
    return {
      role: "advisor",
      doc: advisor,
      label: "advisor account",
      recipientName: advisor.name || "SafeLink Staff",
    };
  }
  if (admin) {
    return {
      role: "admin",
      doc: admin,
      label: "administrator account",
      recipientName: admin.name || "SafeLink Staff",
    };
  }
  if (reviewer) {
    return {
      role: "reviewer",
      doc: reviewer,
      label: "reviewer account",
      recipientName: reviewer.name || "SafeLink Staff",
    };
  }
  if (org) {
    const contactPerson = org.contact_person_enc
      ? decryptNullableString(org.contact_person_enc, { aad: org.org_id })
      : null;
    return {
      role: "organization",
      doc: org,
      label: "organization account",
      recipientName: contactPerson || org.name || "Organization Administrator",
    };
  }
  return null;
}

export async function requestProfessionalReset(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { email } = req.body ?? {};
    if (typeof email !== "string" || !email.trim()) {
      res.status(400).json({ message: "Email is required." });
      return;
    }

    const normalizedEmail = normalizeEmail(email);
    const match = await findProfessionalByEmail(normalizedEmail);

    if (
      !match ||
      ((match.role === "advisor" ||
        match.role === "reviewer" ||
        match.role === "organization") &&
        !match.doc.active)
    ) {
      res.status(200).json({ message: GENERIC_PROFESSIONAL_RESET_MSG });
      return;
    }

    const otp = generateSixDigitOtp();
    match.doc.resetOtpHash = await bcrypt.hash(otp, 10);
    match.doc.resetOtpExpires = new Date(Date.now() + OTP_EXPIRY_MS);
    match.doc.resetOtpAttempts = 0;
    match.doc.resetTokenHash = null;
    match.doc.resetTokenExpires = null;
    await match.doc.save();

    try {
      await sendPasswordResetOtp(
        normalizedEmail,
        match.recipientName,
        otp,
        match.label,
      );
    } catch (emailError) {
      console.error("Professional reset email error:", emailError);
      match.doc.resetOtpHash = null;
      match.doc.resetOtpExpires = null;
      match.doc.resetOtpAttempts = 0;
      await match.doc.save();
      res.status(500).json({ message: "Failed to send verification email." });
      return;
    }

    res.status(200).json({ message: GENERIC_PROFESSIONAL_RESET_MSG });
  } catch (error) {
    console.error("Request professional reset error:", error);
    res.status(500).json({ message: "Failed to process password reset request." });
  }
}

export async function verifyProfessionalResetOtp(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { email, otp } = req.body ?? {};
    if (typeof email !== "string" || !email.trim()) {
      res.status(400).json({ message: "Email is required." });
      return;
    }
    if (typeof otp !== "string" || !/^\d{6}$/.test(otp.trim())) {
      res.status(400).json({ message: "Verification code must be 6 digits." });
      return;
    }

    const normalizedEmail = normalizeEmail(email);
    const match = await findProfessionalByEmail(normalizedEmail);

    if (!match || !match.doc.resetOtpHash || !match.doc.resetOtpExpires) {
      await bcrypt.compare(otp.trim(), DUMMY_BCRYPT_HASH);
      res.status(400).json({ message: "Invalid or expired verification code." });
      return;
    }

    const { doc } = match;
    if (doc.resetOtpExpires.getTime() < Date.now()) {
      doc.resetOtpHash = null;
      doc.resetOtpExpires = null;
      doc.resetOtpAttempts = 0;
      await doc.save();
      res.status(400).json({ message: "Verification code has expired. Please request a new code." });
      return;
    }

    if ((doc.resetOtpAttempts ?? 0) >= MAX_FAILED_ATTEMPTS) {
      res.status(429).json({
        message: "Too many incorrect attempts. Please request a new code.",
      });
      return;
    }

    const otpMatches = await bcrypt.compare(otp.trim(), doc.resetOtpHash);
    if (!otpMatches) {
      doc.resetOtpAttempts = (doc.resetOtpAttempts ?? 0) + 1;
      await doc.save();
      res.status(400).json({ message: "Invalid or expired verification code." });
      return;
    }

    const resetToken = randomBytes(32).toString("hex");
    doc.resetTokenHash = hashSha256(resetToken);
    doc.resetTokenExpires = new Date(Date.now() + OTP_EXPIRY_MS);
    doc.resetOtpHash = null;
    doc.resetOtpExpires = null;
    doc.resetOtpAttempts = 0;
    await doc.save();

    res.status(200).json({
      message: "Verification code confirmed.",
      resetToken,
    });
  } catch (error) {
    console.error("Verify professional reset OTP error:", error);
    res.status(500).json({ message: "Failed to verify code." });
  }
}

export async function resetProfessionalPassword(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { email, resetToken, newPassword, confirmPassword } = req.body ?? {};
    if (typeof email !== "string" || !email.trim()) {
      res.status(400).json({ message: "Email is required." });
      return;
    }
    if (typeof resetToken !== "string" || !resetToken.trim()) {
      res.status(400).json({ message: "Reset token is required." });
      return;
    }

    const pwCheck = validatePassword(newPassword);
    if (!pwCheck.ok) {
      res.status(400).json({ message: pwCheck.message });
      return;
    }
    if (typeof confirmPassword !== "string" || pwCheck.value !== confirmPassword) {
      res.status(400).json({ message: "Passwords do not match." });
      return;
    }

    const normalizedEmail = normalizeEmail(email);
    const match = await findProfessionalByEmail(normalizedEmail);

    if (
      !match ||
      !match.doc.resetTokenHash ||
      !match.doc.resetTokenExpires ||
      match.doc.resetTokenExpires.getTime() < Date.now()
    ) {
      res.status(400).json({ message: "Invalid or expired reset session." });
      return;
    }

    const providedHash = hashSha256(resetToken.trim());
    if (!safeEqualHex(providedHash, match.doc.resetTokenHash)) {
      res.status(400).json({ message: "Invalid or expired reset session." });
      return;
    }

    const { doc, role } = match;
    const currentHash =
      role === "admin" || role === "organization"
        ? doc.password_hash
        : doc.passwordHash;
    if (currentHash && (await bcrypt.compare(pwCheck.value, currentHash))) {
      res.status(400).json({
        message: "New password must be different from the current password.",
      });
      return;
    }

    const newHash = await bcrypt.hash(pwCheck.value, 10);
    if (role === "admin" || role === "organization") {
      doc.password_hash = newHash;
    } else {
      doc.passwordHash = newHash;
    }

    doc.mustChangePassword = false;
    doc.token_version = (doc.token_version ?? 0) + 1;
    doc.failed_login_attempts = 0;
    doc.lockout_until = null;
    doc.resetTokenHash = null;
    doc.resetTokenExpires = null;
    doc.resetOtpHash = null;
    doc.resetOtpExpires = null;
    doc.resetOtpAttempts = 0;
    await doc.save();

    res.status(200).json({ message: "Password reset successfully." });
  } catch (error) {
    console.error("Reset professional password error:", error);
    res.status(500).json({ message: "Failed to reset password." });
  }
}
