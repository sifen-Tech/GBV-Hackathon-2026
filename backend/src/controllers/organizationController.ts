import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import {
  ORGANIZATION_TYPES,
  Organization,
  type OrganizationType,
} from "../models/Organization";
import { Invoice } from "../models/Invoice";
import { Plan } from "../models/Plan";
import { Subscription } from "../models/Subscription";
import { Payment, type PaymentProviderName } from "../models/Payment";
import { OrganizationInvite } from "../models/OrganizationInvite";
import { OrgAggregate } from "../models/OrgAggregate";
import type { OrganizationRequest } from "../middleware/orgAuthMiddleware";
import {
  clearRateLimitIdentifier,
} from "../middleware/rateLimitMiddleware";
import { setAuthCookie, signAuthToken } from "../middleware/authMiddleware";
import {
  computeBlindIndex,
  decryptNullableString,
  decryptString,
  encryptNullableString,
  encryptString,
} from "../services/crypto/encryptionService";
import {
  sendOrganizationInvitationEmail,
  sendOrganizationVerificationOtp,
} from "../services/emailService";
import { writeAudit } from "../modules/civic/audit";
import { createWithUniqueId, isDuplicateKeyError } from "../utils/idGenerator";
import {
  computePlanSubscriptionAmount,
  ensureDefaultPlansSeeded,
  sanitizePlanForClient,
} from "../services/org/planService";
import {
  computeInviteExpiryDate,
  expireStaleInvites,
  generateHighEntropyToken,
  generateInviteId,
  hashEmployeeId,
  hashInviteToken,
} from "../services/org/inviteService";
import { getPaymentProvider } from "../services/payment/PaymentProvider";
import { validateAndPreparePaymentProof } from "../services/payment/paymentProofStorageService";
import {
  FORBIDDEN_ORG_RESPONSE_FIELDS,
  getCoarsePeriodLabel,
  getOrgMinGroupSize,
  getOrgStatsRefreshCadence,
} from "../config/orgMetricsConfig";

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

export const REQUIRED_ORG_PRIVACY_STATEMENT =
  "You will not be able to see who among your employees uses SafeLink, chats with advisors or submits a report. You will only see anonymous, grouped statistics.";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function getFrontendBaseUrl(): string {
  const configured =
    process.env.FRONTEND_URL?.split(",")[0]?.trim() ||
    process.env.CORS_ORIGINS?.split(",")[0]?.trim() ||
    "http://localhost:5173";
  return configured.replace(/\/+$/, "");
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  // Prevent CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Runtime defense-in-depth guard ensuring no forbidden per-person or
 * identifying field ever leaves an organization endpoint.
 */
export function assertNoForbiddenOrgFields(payload: unknown): void {
  const forbiddenSet = new Set<string>(FORBIDDEN_ORG_RESPONSE_FIELDS);
  const scan = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) scan(item);
      return;
    }
    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      if (forbiddenSet.has(key)) {
        throw new Error(`Forbidden field "${key}" detected in org response.`);
      }
      scan(val);
    }
  };
  scan(payload);
}

export function computeOrganizationDisplayStatus(
  org: { active?: boolean; approval_status?: string },
  sub?: { status?: string; current_period_end?: Date | string | null } | null,
): string {
  const approval = org.approval_status || (org.active === false ? "suspended" : "approved");
  if (!org.active || approval === "suspended") return "Suspended";
  if (approval === "rejected") return "Rejected";
  if (approval === "info_requested") return "Additional Info Requested";
  if (approval === "pending_approval") return "Pending Approval";
  if (
    sub?.status === "expired" ||
    (sub?.status === "active" &&
      sub.current_period_end &&
      new Date(sub.current_period_end).getTime() <= Date.now())
  ) {
    return "Subscription Expired";
  }
  return "Approved";
}

function decryptOrganizationProfile(org: any) {
  const orgId = String(org.org_id);
  const city = decryptString(org.city_enc, { aad: orgId });
  const address = org.address_enc
    ? decryptNullableString(org.address_enc, { aad: orgId })
    : city;
  return {
    org_id: orgId,
    org_code: orgId,
    name: org.name,
    type: org.type,
    contact_person: decryptString(org.contact_person_enc, { aad: orgId }),
    contact_position: org.contact_position_enc
      ? decryptNullableString(org.contact_position_enc, { aad: orgId })
      : null,
    contact_email: decryptString(org.contact_email_enc, { aad: orgId }),
    email_verified: Boolean(org.email_verified),
    phone: decryptString(org.phone_enc, { aad: orgId }),
    address: address || city,
    city,
    country: decryptString(org.country_enc, { aad: orgId }),
    approximate_employees: org.approximate_employees,
    website: decryptNullableString(org.website_enc, { aad: orgId }),
    description: org.description_enc
      ? decryptNullableString(org.description_enc, { aad: orgId })
      : null,
    registration_number: decryptNullableString(org.registration_number_enc, {
      aad: orgId,
    }),
    active: Boolean(org.active),
    approval_status:
      org.approval_status || (org.active === false ? "suspended" : "approved"),
    approval_note: org.approval_note ?? null,
    reviewed_at: org.reviewed_at ?? null,
    privacy_agreement_accepted_at: org.privacy_agreement_accepted_at,
    created_at: org.created_at,
  };
}

// ============================================================================
// PUBLIC: PLANS & ORGANIZATION REGISTRATION
// ============================================================================

export async function listPublicPlans(
  _req: Request,
  res: Response,
): Promise<void> {
  try {
    await ensureDefaultPlansSeeded();
    const plans = await Plan.find({ active: true })
      .sort({ sort_order: 1, code: 1 })
      .lean();
    res.status(200).json({
      plans: plans.map(sanitizePlanForClient),
    });
  } catch (error) {
    console.error("List public plans error:", error);
    res.status(500).json({ message: "Failed to load subscription plans." });
  }
}

export async function registerOrganization(
  req: Request,
  res: Response,
): Promise<void> {
  let createdOrgId: string | null = null;
  try {
    await ensureDefaultPlansSeeded();
    const body = req.body ?? {};
    const {
      name,
      type,
      contact_person,
      contact_position,
      contact_email,
      phone,
      address,
      city,
      country,
      approximate_employees,
      website,
      description,
      registration_number,
      password,
      confirm_password,
      privacy_agreement_accepted,
      plan_code = "basic",
    } = body;

    if (typeof name !== "string" || name.trim().length < 2) {
      res.status(400).json({ message: "Organization name is required." });
      return;
    }
    if (
      typeof type !== "string" ||
      !(ORGANIZATION_TYPES as readonly string[]).includes(type)
    ) {
      res.status(400).json({ message: "Please select a valid organization type." });
      return;
    }
    if (typeof contact_person !== "string" || !contact_person.trim()) {
      res.status(400).json({ message: "Contact person name is required." });
      return;
    }
    if (typeof contact_email !== "string" || !isValidEmail(normalizeEmail(contact_email))) {
      res.status(400).json({ message: "A valid contact email is required." });
      return;
    }
    if (typeof phone !== "string" || phone.trim().length < 7) {
      res.status(400).json({ message: "A valid contact phone number is required." });
      return;
    }
    const resolvedAddress =
      typeof address === "string" && address.trim()
        ? address.trim()
        : typeof city === "string" && city.trim()
          ? city.trim()
          : "";
    const resolvedCity =
      typeof city === "string" && city.trim() ? city.trim() : resolvedAddress;
    if (!resolvedAddress) {
      res.status(400).json({ message: "Organization address is required." });
      return;
    }
    if (typeof country !== "string" || !country.trim()) {
      res.status(400).json({ message: "Country is required." });
      return;
    }

    const employeeCount = Number(approximate_employees);
    if (!Number.isInteger(employeeCount) || employeeCount < 1 || employeeCount > 1000000) {
      res.status(400).json({
        message: "Approximate number of employees must be a positive whole number.",
      });
      return;
    }

    if (privacy_agreement_accepted !== true) {
      res.status(400).json({
        message:
          "You must agree to the employee privacy commitment before registering.",
      });
      return;
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 72) {
      res.status(400).json({
        message: "Password must be between 8 and 72 characters.",
      });
      return;
    }
    if (confirm_password !== undefined && password !== confirm_password) {
      res.status(400).json({ message: "Passwords do not match." });
      return;
    }

    const plan = await Plan.findOne({
      code: String(plan_code || "basic").trim().toLowerCase(),
      active: true,
    }).lean();
    if (!plan) {
      res.status(400).json({ message: "Selected subscription plan was not found." });
      return;
    }

    const normalizedEmail = normalizeEmail(contact_email);
    const emailHash = computeBlindIndex(normalizedEmail);
    const existingByName = await Organization.findOne({
      name: { $regex: new RegExp(`^${name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") },
      approval_status: { $ne: "rejected" },
    })
      .select("org_id")
      .lean();
    if (existingByName) {
      res.status(409).json({
        message: "An organization with this name is already registered or pending review.",
      });
      return;
    }
    const otp = randomInt(100000, 1000000).toString();
    const [password_hash, otpHash] = await Promise.all([
      bcrypt.hash(password, 10),
      bcrypt.hash(otp, 10),
    ]);

    const org = await createWithUniqueId(
      "ORG",
      async (orgId) =>
        Organization.create({
          org_id: orgId,
          name: name.trim().slice(0, 200),
          type: type as OrganizationType,
          contact_person_enc: encryptString(contact_person.trim().slice(0, 120), orgId),
          contact_position_enc: encryptNullableString(
            typeof contact_position === "string" && contact_position.trim()
              ? contact_position.trim().slice(0, 120)
              : null,
            orgId,
          ),
          contact_email_enc: encryptString(normalizedEmail, orgId),
          contact_email_hash: emailHash,
          email_verified: false,
          email_verification_code_hash: otpHash,
          email_verification_expires: new Date(Date.now() + OTP_EXPIRY_MS),
          email_verification_attempts: 0,
          phone_enc: encryptString(phone.trim().slice(0, 40), orgId),
          address_enc: encryptString(resolvedAddress.slice(0, 250), orgId),
          city_enc: encryptString(resolvedCity.slice(0, 80), orgId),
          country_enc: encryptString(country.trim().slice(0, 80), orgId),
          approximate_employees: employeeCount,
          website_enc: encryptNullableString(
            typeof website === "string" && website.trim()
              ? website.trim().slice(0, 200)
              : null,
            orgId,
          ),
          description_enc: encryptNullableString(
            typeof description === "string" && description.trim()
              ? description.trim().slice(0, 1000)
              : null,
            orgId,
          ),
          registration_number_enc: encryptNullableString(
            typeof registration_number === "string" && registration_number.trim()
              ? registration_number.trim().slice(0, 100)
              : null,
            orgId,
          ),
          privacy_agreement_accepted_at: new Date(),
          privacy_agreement_text: REQUIRED_ORG_PRIVACY_STATEMENT,
          password_hash,
          mustChangePassword: false,
          active: true,
          approval_status: "pending_approval",
          approval_note: null,
          token_version: 0,
        }),
      "org_id",
    );
    createdOrgId = org.org_id;

    const billingPreview = computePlanSubscriptionAmount(plan as any, employeeCount);
    const subscription = await createWithUniqueId(
      "SUB",
      async (subId) =>
        Subscription.create({
          subscription_id: subId,
          org_id: org.org_id,
          plan_code: plan.code,
          plan_name: plan.name,
          pricing_model: billingPreview.pricing_model,
          unit_price: billingPreview.unit_price,
          computed_amount: billingPreview.computed_amount,
          currency: billingPreview.currency,
          seat_count_billed: billingPreview.seat_count_billed,
          billing_period: plan.billing_period,
          seat_limit: plan.seat_limit,
          seats_used: 0,
          entitlements: plan.entitlements,
          status: "pending_payment",
          access_epoch: 1,
        }),
      "subscription_id",
    );

    let verificationEmailSent = true;
    try {
      await sendOrganizationVerificationOtp(normalizedEmail, org.name, otp);
    } catch (emailErr) {
      console.warn("Organization verification OTP email failed:", emailErr instanceof Error ? emailErr.message : "error");
      verificationEmailSent = false;
    }

    await writeAudit({
      actorId: org.org_id,
      action: "org.registered",
      targetType: "organization",
      targetId: org.org_id,
    });
    await writeAudit({
      actorId: org.org_id,
      action: "org.plan_chosen",
      targetType: "subscription",
      targetId: subscription.subscription_id,
    });

    const token = signAuthToken({
      id: org.org_id,
      role: "organization",
      token_version: org.token_version,
    });
    setAuthCookie(res, token);

    const responsePayload = {
      message: "Organization registered successfully. Please verify your contact email.",
      token,
      role: "organization" as const,
      id: org.org_id,
      verification_email_sent: verificationEmailSent,
      organization: decryptOrganizationProfile(org),
      subscription: {
        subscription_id: subscription.subscription_id,
        plan_code: subscription.plan_code,
        plan_name: subscription.plan_name,
        status: subscription.status,
        seats_purchased: subscription.seat_limit,
        entitlements: subscription.entitlements,
      },
    };
    assertNoForbiddenOrgFields(responsePayload);
    res.status(201).json(responsePayload);
  } catch (error) {
    if (createdOrgId) {
      await Organization.deleteOne({ org_id: createdOrgId }).catch(() => {});
      await Subscription.deleteOne({ org_id: createdOrgId }).catch(() => {});
    }
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        message: "An organization with this contact email is already registered.",
      });
      return;
    }
    console.error("Register organization error:", error);
    res.status(500).json({ message: "Failed to register organization." });
  }
}

// ============================================================================
// EMAIL VERIFICATION (ORG AUTHENTICATED)
// ============================================================================

export async function verifyOrganizationEmail(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const { code } = req.body ?? {};
    if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
      res.status(400).json({ message: "Verification code must be 6 digits." });
      return;
    }

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }
    if (org.email_verified) {
      res.status(200).json({
        message: "Email is already verified.",
        email_verified: true,
      });
      return;
    }

    if (
      !org.email_verification_code_hash ||
      !org.email_verification_expires ||
      org.email_verification_expires.getTime() < Date.now()
    ) {
      res.status(400).json({
        message: "Verification code is invalid or has expired. Please request a new code.",
      });
      return;
    }

    if ((org.email_verification_attempts ?? 0) >= MAX_OTP_ATTEMPTS) {
      res.status(429).json({
        message: "Too many verification attempts. Please request a new code.",
      });
      return;
    }

    const matched = await bcrypt.compare(
      code.trim(),
      org.email_verification_code_hash,
    );
    if (!matched) {
      org.email_verification_attempts =
        (org.email_verification_attempts ?? 0) + 1;
      await org.save();
      res.status(400).json({ message: "Invalid or expired verification code." });
      return;
    }

    org.email_verified = true;
    org.email_verification_code_hash = null;
    org.email_verification_expires = null;
    org.email_verification_attempts = 0;
    await org.save();

    clearRateLimitIdentifier("org-verify-email", orgId);

    await writeAudit({
      actorId: orgId,
      action: "org.email_verified",
      targetType: "organization",
      targetId: orgId,
    });

    res.status(200).json({
      message: "Organization email verified successfully.",
      email_verified: true,
    });
  } catch (error) {
    console.error("Verify organization email error:", error);
    res.status(500).json({ message: "Failed to verify organization email." });
  }
}

export async function resendOrganizationVerification(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }
    if (org.email_verified) {
      res.status(200).json({
        message: "Email is already verified.",
        email_verified: true,
      });
      return;
    }

    const otp = randomInt(100000, 1000000).toString();
    org.email_verification_code_hash = await bcrypt.hash(otp, 10);
    org.email_verification_expires = new Date(Date.now() + OTP_EXPIRY_MS);
    org.email_verification_attempts = 0;
    await org.save();

    const email = decryptString(org.contact_email_enc, { aad: orgId });
    await sendOrganizationVerificationOtp(email, org.name, otp);

    res.status(200).json({
      message: "A new verification code has been sent to your organization contact email.",
    });
  } catch (error) {
    console.error("Resend organization verification error:", error);
    res.status(500).json({
      message: "Failed to send verification code. Please check email settings.",
    });
  }
}

// ============================================================================
// ORGANIZATION DASHBOARD: OVERVIEW, SETTINGS, BILLING & PAYMENTS
// ============================================================================

export async function getMyOrganizationOverview(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    await ensureDefaultPlansSeeded();

    const [org, sub, latestAgg] = await Promise.all([
      Organization.findOne({ org_id: orgId }).lean(),
      Subscription.findOne({ org_id: orgId }).lean(),
      OrgAggregate.findOne({ org_id: orgId })
        .sort({ period_label: -1 })
        .lean(),
    ]);

    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }

    const minGroupSize = getOrgMinGroupSize();
    const displayStatus = computeOrganizationDisplayStatus(org, sub);
    const payload = {
      organization: {
        ...decryptOrganizationProfile(org),
        display_status: displayStatus,
      },
      subscription: sub
        ? {
            subscription_id: sub.subscription_id,
            plan_code: sub.plan_code,
            plan_name: sub.plan_name,
            pricing_model: sub.pricing_model ?? "fixed",
            unit_price: sub.unit_price ?? null,
            computed_amount: sub.computed_amount ?? null,
            currency: sub.currency ?? "ETB",
            seat_count_billed: sub.seat_count_billed ?? org.approximate_employees,
            billing_period: sub.billing_period,
            status: sub.status,
            seats_purchased: sub.seat_limit,
            seats_used: sub.seats_used ?? 0,
            entitlements: sub.entitlements,
            current_period_start: sub.current_period_start,
            current_period_end: sub.current_period_end,
            access_epoch: sub.access_epoch,
          }
        : null,
      seat_summary: {
        seats_purchased: sub?.seat_limit ?? 0,
        seats_used: sub?.seats_used ?? 0,
        accounts_activated: latestAgg?.accounts_activated ?? {
          value: null,
          suppressed: true,
          display: `fewer than ${minGroupSize}`,
        },
        batch_period: latestAgg?.period_label ?? null,
        refresh_cadence: getOrgStatsRefreshCadence(),
      },
      privacy_notice: REQUIRED_ORG_PRIVACY_STATEMENT,
      dedicated_support_contact:
        sub?.status === "active" &&
        Array.isArray(sub.entitlements) &&
        sub.entitlements.includes("dedicated_org_support")
          ? {
              available: true,
              channel: "Dedicated Organizational Support (Placeholder)",
              contact_email:
                process.env.DEDICATED_ORG_SUPPORT_EMAIL ||
                "org-support-placeholder@safelink.example",
              note: "Dedicated organizational support channel placeholder.",
            }
          : { available: false },
    };

    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Get org overview error:", error);
    res.status(500).json({ message: "Failed to load organization overview." });
  }
}

export async function updateMyOrganizationSettings(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }

    const {
      contact_person,
      contact_position,
      phone,
      address,
      city,
      country,
      approximate_employees,
      website,
      description,
      registration_number,
      resubmit_for_approval,
    } = req.body ?? {};

    if (typeof contact_person === "string" && contact_person.trim()) {
      org.contact_person_enc = encryptString(
        contact_person.trim().slice(0, 120),
        orgId,
      );
    }
    if (contact_position !== undefined) {
      org.contact_position_enc = encryptNullableString(
        typeof contact_position === "string" && contact_position.trim()
          ? contact_position.trim().slice(0, 120)
          : null,
        orgId,
      );
    }
    if (typeof phone === "string" && phone.trim().length >= 7) {
      org.phone_enc = encryptString(phone.trim().slice(0, 40), orgId);
    }
    if (typeof address === "string" && address.trim()) {
      org.address_enc = encryptString(address.trim().slice(0, 250), orgId);
    }
    if (typeof city === "string" && city.trim()) {
      org.city_enc = encryptString(city.trim().slice(0, 80), orgId);
    }
    if (typeof country === "string" && country.trim()) {
      org.country_enc = encryptString(country.trim().slice(0, 80), orgId);
    }
    if (approximate_employees !== undefined) {
      const emp = Number(approximate_employees);
      if (!Number.isInteger(emp) || emp < 1) {
        res.status(400).json({
          message: "Approximate employees must be a positive whole number.",
        });
        return;
      }
      org.approximate_employees = emp;
    }
    if (website !== undefined) {
      org.website_enc = encryptNullableString(
        typeof website === "string" && website.trim()
          ? website.trim().slice(0, 200)
          : null,
        orgId,
      );
    }
    if (description !== undefined) {
      org.description_enc = encryptNullableString(
        typeof description === "string" && description.trim()
          ? description.trim().slice(0, 1000)
          : null,
        orgId,
      );
    }
    if (registration_number !== undefined) {
      org.registration_number_enc = encryptNullableString(
        typeof registration_number === "string" && registration_number.trim()
          ? registration_number.trim().slice(0, 100)
          : null,
        orgId,
      );
    }
    if (resubmit_for_approval === true && org.approval_status === "info_requested") {
      org.approval_status = "pending_approval";
      org.approval_note = null;
    }

    await org.save();

    const payload = {
      message: "Organization settings updated.",
      organization: decryptOrganizationProfile(org),
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Update org settings error:", error);
    res.status(500).json({ message: "Failed to update organization settings." });
  }
}

export async function selectMyOrganizationPlan(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    await ensureDefaultPlansSeeded();

    const planCode =
      typeof req.body?.plan_code === "string"
        ? req.body.plan_code.trim().toLowerCase()
        : "";
    const plan = await Plan.findOne({ code: planCode, active: true }).lean();
    if (!plan) {
      res.status(400).json({ message: "Selected plan is not available." });
      return;
    }

    const [org, sub] = await Promise.all([
      Organization.findOne({ org_id: orgId }).lean(),
      Subscription.findOne({ org_id: orgId }),
    ]);
    if (!org || !sub) {
      res.status(404).json({ message: "Subscription record not found." });
      return;
    }

    const billing = computePlanSubscriptionAmount(
      plan as any,
      org.approximate_employees ?? 1,
    );
    sub.plan_code = plan.code;
    sub.plan_name = plan.name;
    sub.pricing_model = billing.pricing_model;
    sub.unit_price = billing.unit_price;
    sub.computed_amount = billing.computed_amount;
    sub.currency = billing.currency;
    sub.seat_count_billed = billing.seat_count_billed;
    sub.billing_period = plan.billing_period;
    sub.seat_limit = plan.seat_limit;
    sub.entitlements = plan.entitlements;
    if (sub.status === "expired") {
      sub.status = "pending_payment";
    }
    await sub.save();

    await writeAudit({
      actorId: orgId,
      action: "org.plan_chosen",
      targetType: "subscription",
      targetId: sub.subscription_id,
    });

    const payload = {
      message: "Subscription plan selected.",
      subscription: {
        subscription_id: sub.subscription_id,
        plan_code: sub.plan_code,
        plan_name: sub.plan_name,
        pricing_model: sub.pricing_model,
        unit_price: sub.unit_price,
        computed_amount: sub.computed_amount,
        currency: sub.currency,
        seat_count_billed: sub.seat_count_billed,
        billing_period: sub.billing_period,
        status: sub.status,
        seats_purchased: sub.seat_limit,
        seats_used: sub.seats_used ?? 0,
        entitlements: sub.entitlements,
      },
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Select org plan error:", error);
    res.status(500).json({ message: "Failed to select subscription plan." });
  }
}

export async function listMyOrganizationPayments(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const [payments, invoices] = await Promise.all([
      Payment.find({ org_id: orgId }).sort({ created_at: -1 }).lean(),
      Invoice.find({ org_id: orgId })
        .sort({ issued_at: -1 })
        .lean()
        .catch(() => []),
    ]);

    const payload = {
      bank_instructions: {
        bank_name: process.env.BANK_TRANSFER_BANK_NAME || "CONFIGURE_BANK_NAME",
        account_name:
          process.env.BANK_TRANSFER_ACCOUNT_NAME || "SafeLink Ethiopia",
        account_number:
          process.env.BANK_TRANSFER_ACCOUNT_NUMBER ||
          "CONFIGURE_ACCOUNT_NUMBER",
      },
      payments: payments.map((p) => ({
        payment_id: p.payment_id,
        plan_code: p.plan_code,
        provider: p.provider,
        amount: p.amount,
        amount_display: p.amount_display,
        currency: p.currency,
        status: p.status,
        transaction_reference: p.transaction_reference,
        proof_display_name: p.proof_display_name,
        rejection_reason: p.rejection_reason,
        created_at: p.created_at,
        reviewed_at: p.reviewed_at,
      })),
      invoices: (invoices || []).map((inv: any) => ({
        invoice_id: inv.invoice_id,
        payment_id: inv.payment_id,
        plan_code: inv.plan_code,
        plan_name: inv.plan_name,
        pricing_model: inv.pricing_model,
        employee_count: inv.employee_count,
        amount: inv.amount,
        amount_display: inv.amount_display,
        currency: inv.currency,
        status: inv.status,
        is_demo: Boolean(inv.is_demo),
        issued_at: inv.issued_at,
        paid_at: inv.paid_at,
        period_start: inv.period_start,
        period_end: inv.period_end,
      })),
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("List org payments error:", error);
    res.status(500).json({ message: "Failed to load payment history." });
  }
}

export async function submitOrganizationPayment(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    await ensureDefaultPlansSeeded();

    const [org, sub] = await Promise.all([
      Organization.findOne({ org_id: orgId }).lean(),
      Subscription.findOne({ org_id: orgId }),
    ]);
    if (!org || !sub) {
      res.status(404).json({ message: "Subscription record not found." });
      return;
    }
    const approvalStatus =
      org.approval_status || (org.active === false ? "suspended" : "approved");
    if (approvalStatus !== "approved" || !org.active) {
      res.status(403).json({
        message:
          "Your organization must be approved by a SafePath administrator before activating a subscription.",
        code: "ORG_APPROVAL_REQUIRED",
        approval_status: approvalStatus,
      });
      return;
    }

    const rawProvider = req.body?.provider;
    const providerName: PaymentProviderName =
      rawProvider === "gateway_stub" ? "gateway_stub" : "manual_bank_transfer";

    const requestedPlanCode =
      typeof req.body?.plan_code === "string" && req.body.plan_code.trim()
        ? req.body.plan_code.trim().toLowerCase()
        : sub.plan_code;

    const plan = await Plan.findOne({
      code: requestedPlanCode,
      active: true,
    }).lean();
    if (!plan) {
      res.status(400).json({ message: "Selected plan is not available." });
      return;
    }

    const txRef =
      typeof req.body?.transaction_reference === "string"
        ? req.body.transaction_reference.trim()
        : "";
    if (providerName === "manual_bank_transfer" && !txRef) {
      res.status(400).json({
        message: "Bank transfer transaction reference is required.",
      });
      return;
    }

    const rawIdempotencyKey =
      (req.headers["idempotency-key"] as string | undefined) ||
      req.body?.idempotency_key;
    const idempotencyKey =
      typeof rawIdempotencyKey === "string" && rawIdempotencyKey.trim()
        ? `${orgId}:${rawIdempotencyKey.trim().slice(0, 100)}`
        : `${orgId}:${providerName}:${plan.code}:${txRef || Date.now()}`;

    let proofFile:
      | {
          buffer: Buffer;
          mimeType: string;
          displayName: string;
          sizeBytes: number;
        }
      | undefined;

    if (req.file) {
      const checked = validateAndPreparePaymentProof({
        buffer: req.file.buffer,
        mimetype: req.file.mimetype,
        originalname: req.file.originalname,
      });
      if (!checked.ok) {
        res.status(400).json({ message: checked.message });
        return;
      }
      proofFile = {
        buffer: checked.buffer,
        mimeType: checked.mimeType,
        displayName: checked.displayName,
        sizeBytes: checked.sizeBytes,
      };
    } else if (providerName === "manual_bank_transfer") {
      res.status(400).json({
        message: "Please upload a bank transfer proof document or image.",
      });
      return;
    }

    // Update pending plan choice on subscription (status remains pending until admin approves)
    const billing = computePlanSubscriptionAmount(
      plan as any,
      org.approximate_employees ?? 1,
    );
    if (sub.plan_code !== plan.code || sub.computed_amount !== billing.computed_amount) {
      sub.plan_code = plan.code;
      sub.plan_name = plan.name;
      sub.pricing_model = billing.pricing_model;
      sub.unit_price = billing.unit_price;
      sub.computed_amount = billing.computed_amount;
      sub.currency = billing.currency;
      sub.seat_count_billed = billing.seat_count_billed;
      sub.billing_period = plan.billing_period;
      sub.seat_limit = plan.seat_limit;
      sub.entitlements = plan.entitlements;
      await sub.save();
    }

    const provider = getPaymentProvider(providerName);
    const result = await provider.initiatePayment({
      orgId,
      subscriptionId: sub.subscription_id,
      plan: plan as any,
      employeeCount: org.approximate_employees ?? 1,
      idempotencyKey,
      transactionReference: txRef,
      notes: typeof req.body?.notes === "string" ? req.body.notes : undefined,
      proofFile,
    });

    const payload = {
      message: result.duplicate
        ? "Payment submission already recorded."
        : providerName === "gateway_stub"
          ? "Gateway stub payment recorded (no real charge processed)."
          : "Bank transfer proof submitted for SafeLink administrator review.",
      duplicate: result.duplicate,
      instructions: result.instructions,
      payment: {
        payment_id: result.payment.payment_id,
        plan_code: result.payment.plan_code,
        provider: result.payment.provider,
        amount: result.payment.amount,
        amount_display: result.payment.amount_display,
        currency: result.payment.currency,
        status: result.payment.status,
        transaction_reference: result.payment.transaction_reference,
        proof_display_name: result.payment.proof_display_name,
        created_at: result.payment.created_at,
      },
    };
    assertNoForbiddenOrgFields(payload);
    res.status(result.duplicate ? 200 : 201).json(payload);
  } catch (error) {
    console.error("Submit org payment error:", error);
    res.status(500).json({ message: "Failed to submit payment." });
  }
}

export async function handlePaymentWebhook(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const providerParam = String(req.params.provider || "");
    if (providerParam !== "gateway_stub" && providerParam !== "manual_bank_transfer") {
      res.status(400).json({ message: "Unknown payment provider." });
      return;
    }

    const signature =
      (req.headers["x-safelink-signature"] as string | undefined) ||
      (req.headers["x-webhook-signature"] as string | undefined) ||
      "";
    const rawBody = JSON.stringify(req.body ?? {});

    const provider = getPaymentProvider(providerParam);
    const result = await provider.handleWebhook({
      rawBody,
      signature,
      payload: req.body ?? {},
    });

    res.status(200).json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_WEBHOOK_SIGNATURE") {
      res.status(401).json({ message: "Invalid webhook signature." });
      return;
    }
    if (error instanceof Error && error.message === "INVALID_WEBHOOK_PAYLOAD") {
      res.status(400).json({ message: "Invalid webhook payload." });
      return;
    }
    console.error("Payment webhook error:", error);
    res.status(500).json({ message: "Failed to process webhook." });
  }
}

// ============================================================================
// INVITATIONS (PRIVACY-PRESERVING: NO PER-INVITEE STATUS, NO TOKENS STORED)
// ============================================================================

async function requireVerifiedOrg(orgId: string, res: Response) {
  const [org, sub] = await Promise.all([
    Organization.findOne({ org_id: orgId }).lean(),
    Subscription.findOne({ org_id: orgId }).lean(),
  ]);
  if (!org) {
    res.status(404).json({ message: "Organization not found." });
    return null;
  }
  const approvalStatus =
    org.approval_status || (org.active === false ? "suspended" : "approved");
  if (!org.active || approvalStatus !== "approved") {
    res.status(403).json({
      message:
        "Your organization must be approved by a SafePath administrator before inviting employees.",
      code: "ORG_APPROVAL_REQUIRED",
    });
    return null;
  }
  if (!org.email_verified) {
    res.status(403).json({
      message: "Please verify your organization contact email before sending invitations.",
      code: "EMAIL_VERIFICATION_REQUIRED",
    });
    return null;
  }
  if (!sub || sub.status !== "active") {
    res.status(403).json({
      message:
        "An active subscription is required before inviting employees.",
      code: "ACTIVE_SUBSCRIPTION_REQUIRED",
    });
    return null;
  }
  return org;
}

export async function getMyInvitationSummary(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    await expireStaleInvites(orgId);

    const [sub, allInvites, org] = await Promise.all([
      Subscription.findOne({ org_id: orgId }).lean(),
      OrganizationInvite.find({ org_id: orgId })
        .select("invite_id method max_uses uses_count status expires_at created_coarse")
        .sort({ expires_at: -1 })
        .lean(),
      Organization.findOne({ org_id: orgId })
        .select("email_verified approval_status active approximate_employees")
        .lean(),
    ]);

    const nowMs = Date.now();
    const totalSent = allInvites.length;
    const pendingCount = allInvites.filter((i) => i.status === "pending").length;
    const redeemedCount = allInvites.filter((i) => i.status === "redeemed").length;
    const revokedCount = allInvites.filter((i) => i.status === "revoked").length;
    const expiredCount = allInvites.filter((i) => i.status === "expired").length;
    const activeLinksCount = allInvites.filter(
      (i) =>
        i.method === "link" &&
        i.status === "pending" &&
        new Date(i.expires_at).getTime() > nowMs,
    ).length;

    const approvalStatus =
      org?.approval_status || (org?.active === false ? "suspended" : "approved");

    const payload = {
      org_code: orgId,
      email_verified: Boolean(org?.email_verified),
      approval_status: approvalStatus,
      subscription_status: sub?.status ?? "pending_payment",
      seats_purchased: sub?.seat_limit ?? 0,
      seats_used: sub?.seats_used ?? 0,
      approximate_employees: org?.approximate_employees ?? 0,
      invitations_sent_total: totalSent,
      pending_count: pendingCount,
      redeemed_count: redeemedCount,
      revoked_count: revokedCount,
      expired_count: expiredCount,
      active_invite_links_count: activeLinksCount,
      invitations: allInvites.slice(0, 50).map((i) => ({
        ref: i.invite_id,
        method: i.method === "employee_id" ? "staff_code" : i.method,
        status: i.status,
        max_uses: i.max_uses,
        uses_count: i.uses_count,
        expires_at: i.expires_at,
        created_coarse: i.created_coarse,
      })),
      privacy_tradeoff_note:
        "Per-person identity is never linked to invitations or reports. You can monitor aggregate invitation status, revoke unredeemed invitations, or reset access without seeing which employees joined or used SafePath.",
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Get invitation summary error:", error);
    res.status(500).json({ message: "Failed to load invitation summary." });
  }
}

export async function createEmailInvitations(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    const org = await requireVerifiedOrg(orgId, res);
    if (!org) return;

    const rawEmails = Array.isArray(req.body?.emails)
      ? req.body.emails
      : typeof req.body?.emails === "string"
        ? req.body.emails.split(/[\n,;]+/)
        : [];

    const cleanedEmails = Array.from(
      new Set<string>(
        rawEmails
          .map((e: unknown) => (typeof e === "string" ? normalizeEmail(e) : ""))
          .filter((e: string) => e && isValidEmail(e)),
      ),
    );

    if (cleanedEmails.length === 0) {
      res.status(400).json({
        message: "Please provide at least one valid email address.",
      });
      return;
    }

    const sub = await Subscription.findOne({ org_id: orgId }).lean();
    const maxBatch = Math.min(sub?.seat_limit ?? 50, 200);
    if (cleanedEmails.length > maxBatch) {
      res.status(400).json({
        message: `You can invite up to ${maxBatch} email addresses in a single batch.`,
      });
      return;
    }

    const expiresAt = computeInviteExpiryDate(
      typeof req.body?.expiry_days === "number" ? req.body.expiry_days : undefined,
    );
    const coarsePeriod = getCoarsePeriodLabel(new Date(), "monthly");
    const frontendUrl = getFrontendBaseUrl();

    let createdCount = 0;
    let emailedCount = 0;

    for (const email of cleanedEmails) {
      const inviteId = generateInviteId();
      const rawToken = generateHighEntropyToken();
      const tokenHash = hashInviteToken(rawToken);
      const emailEnc = encryptString(email, inviteId);
      const emailHash = computeBlindIndex(`${orgId}:${email}`);

      await OrganizationInvite.create({
        invite_id: inviteId,
        org_id: orgId,
        method: "email",
        token_hash: tokenHash,
        employee_id_hash: null,
        email_enc: emailEnc,
        email_hash: emailHash,
        max_uses: 1,
        uses_count: 0,
        status: "pending",
        expires_at: expiresAt,
        created_coarse: coarsePeriod,
      });
      createdCount += 1;

      const inviteUrl = `${frontendUrl}/join-organization?invite=${encodeURIComponent(rawToken)}`;
      try {
        await sendOrganizationInvitationEmail({
          email,
          inviteUrl,
          inviteCode: rawToken,
          expiresAt,
        });
        emailedCount += 1;
      } catch {
        // Email transport may be unconfigured in local/test environments; do not log email address or token.
      }
    }

    await writeAudit({
      actorId: orgId,
      action: "org.invitations_created",
      targetType: "organization",
      targetId: orgId,
    });

    const payload = {
      message: "Email invitations created.",
      created_count: createdCount,
      emailed_count: emailedCount,
      expires_at: expiresAt,
    };
    assertNoForbiddenOrgFields(payload);
    res.status(201).json(payload);
  } catch (error) {
    console.error("Create email invitations error:", error);
    res.status(500).json({ message: "Failed to create email invitations." });
  }
}

export async function createEmployeeIdInvitations(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    const org = await requireVerifiedOrg(orgId, res);
    if (!org) return;

    const rawIds = Array.isArray(req.body?.employee_ids)
      ? req.body.employee_ids
      : typeof req.body?.employee_ids === "string"
        ? req.body.employee_ids.split(/[\n,;]+/)
        : [];

    const cleanedIds = Array.from(
      new Set<string>(
        rawIds
          .map((v: unknown) => (typeof v === "string" ? v.trim().toUpperCase() : ""))
          .filter((v: string) => v.length >= 2 && v.length <= 80),
      ),
    );

    if (cleanedIds.length === 0) {
      res.status(400).json({
        message: "Please provide at least one valid employee ID.",
      });
      return;
    }

    const sub = await Subscription.findOne({ org_id: orgId }).lean();
    const maxBatch = Math.min(sub?.seat_limit ?? 50, 500);
    if (cleanedIds.length > maxBatch) {
      res.status(400).json({
        message: `You can upload up to ${maxBatch} employee IDs per batch.`,
      });
      return;
    }

    const expiresAt = computeInviteExpiryDate(
      typeof req.body?.expiry_days === "number" ? req.body.expiry_days : undefined,
    );
    const coarsePeriod = getCoarsePeriodLabel(new Date(), "monthly");

    let createdCount = 0;
    for (const empId of cleanedIds) {
      const empHash = hashEmployeeId(orgId, empId);
      const exists = await OrganizationInvite.exists({
        org_id: orgId,
        method: "employee_id",
        employee_id_hash: empHash,
        status: "pending",
      });
      if (exists) continue;

      await OrganizationInvite.create({
        invite_id: generateInviteId(),
        org_id: orgId,
        method: "employee_id",
        token_hash: null,
        employee_id_hash: empHash,
        email_enc: null,
        email_hash: null,
        max_uses: 1,
        uses_count: 0,
        status: "pending",
        expires_at: expiresAt,
        created_coarse: coarsePeriod,
      });
      createdCount += 1;
    }

    await writeAudit({
      actorId: orgId,
      action: "org.invitations_created",
      targetType: "organization",
      targetId: orgId,
    });

    const payload = {
      message: "Employee ID invitations uploaded securely.",
      created_count: createdCount,
      org_code: orgId,
      expires_at: expiresAt,
    };
    assertNoForbiddenOrgFields(payload);
    res.status(201).json(payload);
  } catch (error) {
    console.error("Create employee ID invitations error:", error);
    res.status(500).json({ message: "Failed to upload employee IDs." });
  }
}

export async function createInviteLink(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    const org = await requireVerifiedOrg(orgId, res);
    if (!org) return;

    const sub = await Subscription.findOne({ org_id: orgId }).lean();
    const seatCap = sub?.seat_limit ?? 50;
    const requestedUses = Number(req.body?.max_uses ?? seatCap);
    if (!Number.isInteger(requestedUses) || requestedUses < 1) {
      res.status(400).json({ message: "Usage limit must be at least 1." });
      return;
    }
    const maxUses = Math.min(requestedUses, seatCap);

    const expiresAt = computeInviteExpiryDate(
      typeof req.body?.expiry_days === "number" ? req.body.expiry_days : undefined,
    );
    const rawToken = generateHighEntropyToken();
    const tokenHash = hashInviteToken(rawToken);
    const coarsePeriod = getCoarsePeriodLabel(new Date(), "monthly");

    await OrganizationInvite.create({
      invite_id: generateInviteId(),
      org_id: orgId,
      method: "link",
      token_hash: tokenHash,
      employee_id_hash: null,
      email_enc: null,
      email_hash: null,
      max_uses: maxUses,
      uses_count: 0,
      status: "pending",
      expires_at: expiresAt,
      created_coarse: coarsePeriod,
    });

    await writeAudit({
      actorId: orgId,
      action: "org.invitations_created",
      targetType: "organization",
      targetId: orgId,
    });

    const inviteUrl = `${getFrontendBaseUrl()}/join-organization?invite=${encodeURIComponent(rawToken)}`;

    const payload = {
      message: "Invitation link created. Copy it now; it will not be shown again.",
      invite_code: rawToken,
      invite_url: inviteUrl,
      max_uses: maxUses,
      expires_at: expiresAt,
    };
    assertNoForbiddenOrgFields(payload);
    res.status(201).json(payload);
  } catch (error) {
    console.error("Create invite link error:", error);
    res.status(500).json({ message: "Failed to create invitation link." });
  }
}

export async function resendPendingEmailInvitations(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    const org = await requireVerifiedOrg(orgId, res);
    if (!org) return;

    await expireStaleInvites(orgId);
    const now = new Date();
    const pendingEmailInvites = await OrganizationInvite.find({
      org_id: orgId,
      method: "email",
      status: "pending",
      expires_at: { $gt: now },
      email_enc: { $ne: null },
    });

    const frontendUrl = getFrontendBaseUrl();

    for (const inv of pendingEmailInvites) {
      if (!inv.email_enc) continue;
      const email = decryptString(inv.email_enc, { aad: inv.invite_id });
      const newToken = generateHighEntropyToken();
      inv.token_hash = hashInviteToken(newToken);
      await inv.save();

      const inviteUrl = `${frontendUrl}/join-organization?invite=${encodeURIComponent(newToken)}`;
      try {
        await sendOrganizationInvitationEmail({
          email,
          inviteUrl,
          inviteCode: newToken,
          expiresAt: inv.expires_at,
        });
      } catch {
        // Never expose recipient or failure details
      }
    }

    // Intentionally omit exact resend count so org cannot infer how many employees joined.
    const payload = {
      message:
        "Any unredeemed email invitations have been queued for resending.",
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Resend pending email invitations error:", error);
    res.status(500).json({ message: "Failed to resend invitations." });
  }
}

export async function revokeAllUnredeemedInvitations(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const result = await OrganizationInvite.updateMany(
      { org_id: orgId, status: "pending" },
      {
        $set: {
          status: "revoked",
          email_enc: null,
          email_hash: null,
        },
      },
    );

    await writeAudit({
      actorId: orgId,
      action: "org.invitations_revoked",
      targetType: "organization",
      targetId: orgId,
    });

    const payload = {
      message: "All unredeemed invitations have been revoked.",
      revoked_count: result.modifiedCount ?? 0,
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Revoke all invitations error:", error);
    res.status(500).json({ message: "Failed to revoke invitations." });
  }
}

export async function resetAllOrganizationAccess(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const updatedSub = await Subscription.findOneAndUpdate(
      { org_id: orgId },
      {
        $inc: { access_epoch: 1 },
        $set: { seats_used: 0 },
      },
      { new: true },
    );

    if (!updatedSub) {
      res.status(404).json({ message: "Subscription record not found." });
      return;
    }

    await OrganizationInvite.updateMany(
      { org_id: orgId, status: "pending" },
      {
        $set: {
          status: "revoked",
          email_enc: null,
          email_hash: null,
        },
      },
    );

    await writeAudit({
      actorId: orgId,
      action: "org.access_reset",
      targetType: "subscription",
      targetId: updatedSub.subscription_id,
    });

    const payload = {
      message:
        "All employee access has been reset and pending invitations revoked. You can now invite current employees.",
      access_epoch: updatedSub.access_epoch,
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Reset org access error:", error);
    res.status(500).json({ message: "Failed to reset organization access." });
  }
}

// ============================================================================
// AGGREGATED STATISTICS (READS ONLY FROM OrgAggregate)
// ============================================================================

export async function getMyOrganizationStatistics(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const sub = await Subscription.findOne({ org_id: orgId }).lean();
    if (!sub) {
      res.status(404).json({ message: "Subscription not found." });
      return;
    }

    const entitlements = Array.isArray(sub.entitlements) ? sub.entitlements : [];
    const hasReports =
      sub.status === "active" &&
      entitlements.includes("organizational_reports");
    const hasAnalytics =
      sub.status === "active" && entitlements.includes("analytics");

    if (!hasReports) {
      res.status(403).json({
        message:
          "Organizational reports require an active Standard or Premium subscription.",
        code: "PLAN_UPGRADE_REQUIRED",
      });
      return;
    }

    const cadence = getOrgStatsRefreshCadence();
    const limit = hasAnalytics ? 12 : 1;
    const aggregates = await OrgAggregate.find({ org_id: orgId, cadence })
      .sort({ period_label: -1 })
      .limit(limit)
      .lean();

    const sanitizeAggregate = (row: any) => ({
      cadence: row.cadence,
      period_label: row.period_label,
      min_group_size: row.min_group_size,
      suppressed_all: row.suppressed_all,
      seats_purchased: row.seats_purchased,
      invitations_sent: row.invitations_sent,
      accounts_activated: row.accounts_activated,
      awareness_views_by_topic: row.suppressed_all
        ? []
        : row.awareness_views_by_topic,
      training_completion_rate: row.training_completion_rate,
      overall_engagement: row.overall_engagement,
      batch_computed_period: row.batch_computed_period,
    });

    const payload = {
      plan_name: sub.plan_name,
      cadence,
      analytics_enabled: hasAnalytics,
      min_group_size: getOrgMinGroupSize(),
      latest: aggregates[0] ? sanitizeAggregate(aggregates[0]) : null,
      history: hasAnalytics ? aggregates.map(sanitizeAggregate) : [],
      privacy_note:
        "Statistics are refreshed in coarse batches only and suppress any group smaller than the minimum threshold.",
    };

    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Get org statistics error:", error);
    res.status(500).json({ message: "Failed to load aggregated statistics." });
  }
}

export async function exportMyOrganizationStatisticsCsv(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const sub = await Subscription.findOne({ org_id: orgId }).lean();
    const entitlements = Array.isArray(sub?.entitlements)
      ? sub!.entitlements
      : [];
    if (
      !sub ||
      sub.status !== "active" ||
      !entitlements.includes("organizational_reports")
    ) {
      res.status(403).json({
        message:
          "Exporting organizational reports requires an active Standard or Premium plan.",
      });
      return;
    }

    const cadence = getOrgStatsRefreshCadence();
    const hasAnalytics = entitlements.includes("analytics");
    const rows = await OrgAggregate.find({ org_id: orgId, cadence })
      .sort({ period_label: -1 })
      .limit(hasAnalytics ? 12 : 1)
      .lean();

    const header = [
      "period",
      "cadence",
      "seats_purchased",
      "invitations_sent",
      "accounts_activated",
      "training_completion_rate",
      "overall_engagement",
      "awareness_views_by_topic",
    ];

    const lines = [header.join(",")];
    for (const r of rows) {
      const topicSummary = r.suppressed_all
        ? `fewer than ${r.min_group_size}`
        : (r.awareness_views_by_topic || [])
            .map((t: any) => `${t.topic}: ${t.views?.display ?? "suppressed"}`)
            .join("; ");

      lines.push(
        [
          escapeCsvCell(r.period_label),
          escapeCsvCell(r.cadence),
          escapeCsvCell(r.seats_purchased),
          escapeCsvCell(r.invitations_sent?.display),
          escapeCsvCell(r.accounts_activated?.display),
          escapeCsvCell(r.training_completion_rate?.display),
          escapeCsvCell(r.overall_engagement?.display),
          escapeCsvCell(topicSummary),
        ].join(","),
      );
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="safelink-org-report-${cadence}.csv"`,
    );
    res.status(200).send(lines.join("\n"));
  } catch (error) {
    console.error("Export org stats CSV error:", error);
    res.status(500).json({ message: "Failed to export CSV report." });
  }
}


export async function resendSingleInvitation(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    const inviteRef = String(req.params.inviteRef || "").trim();
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }
    const org = await requireVerifiedOrg(orgId, res);
    if (!org) return;

    await expireStaleInvites(orgId);
    const inv = await OrganizationInvite.findOne({
      invite_id: inviteRef,
      org_id: orgId,
      method: "email",
      status: "pending",
      expires_at: { $gt: new Date() },
    });
    if (!inv || !inv.email_enc) {
      res.status(404).json({
        message: "Pending email invitation not found or already redeemed/expired.",
      });
      return;
    }

    const email = decryptString(inv.email_enc, { aad: inv.invite_id });
    const newToken = generateHighEntropyToken();
    inv.token_hash = hashInviteToken(newToken);
    await inv.save();

    const inviteUrl = `${getFrontendBaseUrl()}/join-organization?invite=${encodeURIComponent(newToken)}`;
    try {
      await sendOrganizationInvitationEmail({
        email,
        inviteUrl,
        inviteCode: newToken,
        expiresAt: inv.expires_at,
      });
    } catch {
      // Email transport may be unconfigured in local/test environments
    }

    const payload = {
      message: "Invitation resent.",
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Resend single invitation error:", error);
    res.status(500).json({ message: "Failed to resend invitation." });
  }
}

export async function revokeSingleInvitation(
  req: OrganizationRequest,
  res: Response,
): Promise<void> {
  try {
    const orgId = req.auth?.id;
    const inviteRef = String(req.params.inviteRef || "").trim();
    if (!orgId) {
      res.status(401).json({ message: "Authentication required." });
      return;
    }

    const inv = await OrganizationInvite.findOneAndUpdate(
      {
        invite_id: inviteRef,
        org_id: orgId,
        status: "pending",
      },
      {
        $set: {
          status: "revoked",
          email_enc: null,
          email_hash: null,
        },
      },
      { new: true },
    );

    if (!inv) {
      res.status(404).json({
        message: "Pending invitation not found or already redeemed/revoked.",
      });
      return;
    }

    await writeAudit({
      actorId: orgId,
      action: "org.invitations_revoked",
      targetType: "organization",
      targetId: orgId,
    });

    const payload = {
      message: "Pending invitation revoked.",
    };
    assertNoForbiddenOrgFields(payload);
    res.status(200).json(payload);
  } catch (error) {
    console.error("Revoke single invitation error:", error);
    res.status(500).json({ message: "Failed to revoke invitation." });
  }
}
