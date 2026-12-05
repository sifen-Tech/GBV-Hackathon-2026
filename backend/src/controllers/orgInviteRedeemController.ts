import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import {
  ConfidentialProfile,
  type ConfidentialGender,
  type SafeContactMethod,
} from "../models/ConfidentialProfile";
import { Language, Session } from "../models/Session";
import { OrgContentEvent, type OrgContentEventType } from "../models/OrgContentEvent";
import {
  type AuthenticatedRequest,
  setAuthCookie,
  signAuthToken,
} from "../middleware/authMiddleware";
import {
  computeBlindIndex,
  encryptNullableString,
  encryptString,
} from "../services/crypto/encryptionService";
import {
  decryptConfidentialProfileFields,
  encryptConfidentialDetails,
} from "../services/crypto/recordCryptoService";
import {
  type AccountRole,
  createWithUniqueId,
  generateRecoveryCode,
  isDuplicateKeyError,
  normalizeRecoveryCode,
} from "../utils/idGenerator";
import {
  claimSeatAndInviteAtomically,
  rollbackSeatAndInviteClaim,
  validateInviteForRedemption,
} from "../services/org/inviteService";
import {
  getEntitlementsForSurvivor,
  isSurvivorAlreadyActiveInOrg,
  resolveActiveOrgIdForEvent,
} from "../services/entitlementService";
import { getCoarsePeriodLabel } from "../config/orgMetricsConfig";

const GENERIC_INVALID_INVITE = "This invitation is not valid.";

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

function normalizePhone(phone: string): string {
  return phone.trim().replace(/[\s()-]/g, "");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function extractLookupInput(body: Record<string, any>) {
  return {
    inviteToken:
      typeof body?.inviteToken === "string"
        ? body.inviteToken
        : typeof body?.invite_token === "string"
          ? body.invite_token
          : undefined,
    orgCode:
      typeof body?.orgCode === "string"
        ? body.orgCode
        : typeof body?.org_code === "string"
          ? body.org_code
          : undefined,
    employeeId:
      typeof body?.employeeId === "string"
        ? body.employeeId
        : typeof body?.employee_id === "string"
          ? body.employee_id
          : undefined,
  };
}

// ============================================================================
// PUBLIC: VALIDATE INVITATION (NO ACCOUNT LINKING, GENERIC ERRORS)
// ============================================================================

export async function validateInvitation(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const lookup = extractLookupInput(req.body ?? {});
    const check = await validateInviteForRedemption(lookup);
    if (!check.valid) {
      res.status(400).json({ message: GENERIC_INVALID_INVITE });
      return;
    }

    res.status(200).json({
      valid: true,
      organization_name: check.orgName,
      plan_name: check.subscription.plan_name,
      privacy_notice:
        "Your organization pays for your access. It cannot see whether you use SafeLink, chat with an advisor or submit a report.",
      device_warning:
        "If you use a work device or work network, your employer's IT systems may be able to see that you visited this website.",
    });
  } catch {
    res.status(400).json({ message: GENERIC_INVALID_INVITE });
  }
}

// ============================================================================
// PUBLIC: REGISTER NEW ANONYMOUS OR CONFIDENTIAL ACCOUNT VIA INVITE
// ============================================================================

export async function registerAnonymousWithInvite(
  req: Request,
  res: Response,
): Promise<void> {
  let claimed: { orgId: string; inviteId: string; claimedSeat: boolean } | null =
    null;
  try {
    const body = req.body ?? {};
    const { password, language = "en" } = body;

    if (!isValidLanguage(language)) {
      res.status(400).json({ message: "Invalid language. Use am, om, or en." });
      return;
    }

    const pwCheck = validatePassword(password);
    if (!pwCheck.ok) {
      res.status(400).json({ message: pwCheck.message });
      return;
    }

    const lookup = extractLookupInput(body);
    const inviteCheck = await validateInviteForRedemption(lookup);
    if (!inviteCheck.valid) {
      res.status(400).json({ message: GENERIC_INVALID_INVITE });
      return;
    }

    const recoveryCode = generateRecoveryCode();
    const [password_hash, recovery_code_hash] = await Promise.all([
      bcrypt.hash(pwCheck.value, 10),
      bcrypt.hash(normalizeRecoveryCode(recoveryCode), 10),
    ]);

    const session = await createWithUniqueId(
      "SF",
      async (generatedId) => {
        const claim = await claimSeatAndInviteAtomically({
          orgId: inviteCheck.orgId,
          inviteId: inviteCheck.inviteId,
          method: inviteCheck.method,
          safelinkId: generatedId,
        });
        if (!claim.ok) {
          throw new Error("INVITE_CLAIM_FAILED");
        }
        claimed = {
          orgId: inviteCheck.orgId,
          inviteId: inviteCheck.inviteId,
          claimedSeat: claim.claimedSeat,
        };

        return Session.create({
          safelink_id: generatedId,
          password_hash,
          account_type: "anonymous",
          recovery_code_hash,
          org_membership: claim.membership,
          token_version: 0,
          language,
        });
      },
      "safelink_id",
    );

    const token = signAuthToken({
      id: session.safelink_id,
      role: "survivor",
      token_version: session.token_version,
    });
    setAuthCookie(res, token);

    res.status(201).json({
      message: "Anonymous SafeLink account created with organization access.",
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
    if (claimed) {
      await rollbackSeatAndInviteClaim(claimed);
    }
    if (error instanceof Error && error.message === "INVITE_CLAIM_FAILED") {
      res.status(400).json({ message: GENERIC_INVALID_INVITE });
      return;
    }
    console.error("Register anonymous with invite error:", error);
    res.status(500).json({ message: "Failed to create anonymous account." });
  }
}

export async function registerConfidentialWithInvite(
  req: Request,
  res: Response,
): Promise<void> {
  let createdSessionId: string | null = null;
  let claimed: { orgId: string; inviteId: string; claimedSeat: boolean } | null =
    null;
  try {
    const body = req.body ?? {};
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
    } = body;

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

    if (
      typeof gender !== "string" ||
      !VALID_GENDERS.includes(gender as ConfidentialGender)
    ) {
      res.status(400).json({ message: "Invalid gender selection." });
      return;
    }

    let parsedAge: number | null = null;
    if (age !== null && age !== undefined && age !== "") {
      const numericAge = Number(age);
      if (!Number.isInteger(numericAge) || numericAge < 1 || numericAge > 120) {
        res
          .status(400)
          .json({ message: "Age must be a whole number between 1 and 120." });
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

    const lookup = extractLookupInput(body);
    const inviteCheck = await validateInviteForRedemption(lookup);
    if (!inviteCheck.valid) {
      res.status(400).json({ message: GENERIC_INVALID_INVITE });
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
      async (generatedId) => {
        const claim = await claimSeatAndInviteAtomically({
          orgId: inviteCheck.orgId,
          inviteId: inviteCheck.inviteId,
          method: inviteCheck.method,
          safelinkId: generatedId,
        });
        if (!claim.ok) {
          throw new Error("INVITE_CLAIM_FAILED");
        }
        claimed = {
          orgId: inviteCheck.orgId,
          inviteId: inviteCheck.inviteId,
          claimedSeat: claim.claimedSeat,
        };

        return Session.create({
          safelink_id: generatedId,
          password_hash,
          account_type: "confidential",
          recovery_code_hash: null,
          org_membership: claim.membership,
          token_version: 0,
          language: resolvedLanguage,
        });
      },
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
      message: "Confidential SafeLink account created with organization access.",
      token,
      role: "survivor" as AccountRole,
      session: {
        safelink_id: session.safelink_id,
        account_type: "confidential",
        language: session.language,
        created_at: session.created_at,
      },
      profile: decryptConfidentialProfileFields(profile),
    });
  } catch (error) {
    if (createdSessionId) {
      await Session.deleteOne({ safelink_id: createdSessionId }).catch(() => {});
    }
    if (claimed) {
      await rollbackSeatAndInviteClaim(claimed);
    }
    if (error instanceof Error && error.message === "INVITE_CLAIM_FAILED") {
      res.status(400).json({ message: GENERIC_INVALID_INVITE });
      return;
    }
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message:
          "This email or phone number is already associated with another account.",
      });
      return;
    }
    console.error("Register confidential with invite error:", error);
    res.status(500).json({ message: "Failed to create confidential account." });
  }
}

// ============================================================================
// SURVIVOR AUTHENTICATED: JOIN ORG ACCESS, ENTITLEMENTS, ANONYMOUS EVENTS
// ============================================================================

export async function joinOrganizationWithExistingAccount(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  let claimed: { orgId: string; inviteId: string; claimedSeat: boolean } | null =
    null;
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const session = await Session.findOne({ safelink_id: safelinkId });
    if (!session) {
      res.status(404).json({ message: "Account not found." });
      return;
    }

    const lookup = extractLookupInput(req.body ?? {});
    const inviteCheck = await validateInviteForRedemption(lookup);
    if (!inviteCheck.valid) {
      res.status(400).json({ message: GENERIC_INVALID_INVITE });
      return;
    }

    const alreadyActive = await isSurvivorAlreadyActiveInOrg(
      safelinkId,
      inviteCheck.orgId,
      inviteCheck.subscription.access_epoch,
    );

    const claim = await claimSeatAndInviteAtomically({
      orgId: inviteCheck.orgId,
      inviteId: inviteCheck.inviteId,
      method: inviteCheck.method,
      safelinkId,
      skipSeatIncrement: alreadyActive,
    });
    if (!claim.ok) {
      res.status(400).json({ message: GENERIC_INVALID_INVITE });
      return;
    }

    claimed = {
      orgId: inviteCheck.orgId,
      inviteId: inviteCheck.inviteId,
      claimedSeat: claim.claimedSeat,
    };

    session.org_membership = claim.membership;
    await session.save();

    const entitlements = await getEntitlementsForSurvivor(safelinkId);
    res.status(200).json({
      message: "Organization access added to your SafeLink account.",
      entitlements,
    });
  } catch (error) {
    if (claimed) {
      await rollbackSeatAndInviteClaim(claimed);
    }
    console.error("Join organization existing account error:", error);
    res.status(500).json({ message: "Failed to join organization access." });
  }
}

export async function getMyEntitlements(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const entitlements = await getEntitlementsForSurvivor(safelinkId);
    res.status(200).json(entitlements);
  } catch (error) {
    console.error("Get my entitlements error:", error);
    res.status(500).json({ message: "Failed to load entitlements." });
  }
}

export async function recordOrgContentEvent(
  req: AuthenticatedRequest,
  res: Response,
): Promise<void> {
  try {
    const safelinkId = req.auth?.id;
    if (!safelinkId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const { event_type, content_id, topic = "general" } = req.body ?? {};
    const validTypes: OrgContentEventType[] = [
      "awareness_view",
      "training_view",
      "training_complete",
    ];
    if (
      typeof event_type !== "string" ||
      !validTypes.includes(event_type as OrgContentEventType)
    ) {
      res.status(400).json({ message: "Invalid event type." });
      return;
    }
    if (typeof content_id !== "string" || !content_id.trim()) {
      res.status(400).json({ message: "Content ID is required." });
      return;
    }

    const orgId = await resolveActiveOrgIdForEvent(safelinkId);
    if (!orgId) {
      res.status(200).json({ recorded: false });
      return;
    }

    // Store ONLY org_id, content_id, topic, and coarse period — NEVER safelink_id.
    await OrgContentEvent.create({
      org_id: orgId,
      event_type: event_type as OrgContentEventType,
      content_id: content_id.trim().slice(0, 120),
      topic:
        typeof topic === "string" && topic.trim()
          ? topic.trim().slice(0, 80)
          : "general",
      coarse_period: getCoarsePeriodLabel(new Date()),
    });

    res.status(201).json({ recorded: true });
  } catch (error) {
    console.error("Record org content event error:", error);
    res.status(500).json({ message: "Failed to record event." });
  }
}
