import type { Request, Response } from "express";
import type { AdminRequest } from "../middleware/adminAuthMiddleware";
import { Invoice } from "../models/Invoice";
import { Organization } from "../models/Organization";
import { OrganizationInvite } from "../models/OrganizationInvite";
import {
  BILLING_PERIODS,
  PLAN_ENTITLEMENTS,
  PRICING_MODELS,
  Plan,
  type BillingPeriod,
  type PlanEntitlement,
  type PricingModel,
} from "../models/Plan";
import { Subscription } from "../models/Subscription";
import { Payment } from "../models/Payment";
import {
  decryptNullableString,
  decryptString,
} from "../services/crypto/encryptionService";
import { writeAudit } from "../modules/civic/audit";
import {
  ensureDefaultPlansSeeded,
  sanitizePlanForClient,
} from "../services/org/planService";
import { activateSubscriptionForApprovedPayment } from "../services/payment/PaymentProvider";
import {
  downloadDecryptedPaymentProof,
  signPaymentProofToken,
  verifyPaymentProofToken,
} from "../services/payment/paymentProofStorageService";
import { runOrgAggregateBatchJob } from "../jobs/orgAggregateJob";
import {
  assertNoForbiddenOrgFields,
  computeOrganizationDisplayStatus,
} from "./organizationController";

/**
 * Admin views ONLY organization details, subscription status, and payments.
 * NEVER any employee data, account IDs, SAFE IDs, reports, or chats.
 */
export async function adminListOrganizations(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    await ensureDefaultPlansSeeded();
    const [orgs, subs, invites] = await Promise.all([
      Organization.find().sort({ created_at: -1 }).lean(),
      Subscription.find().lean(),
      OrganizationInvite.find()
        .select("org_id status")
        .lean()
        .catch(() => []),
    ]);

    const subByOrg = new Map<string, (typeof subs)[number]>();
    for (const s of subs) {
      subByOrg.set(s.org_id, s);
    }

    const inviteCountsByOrg = new Map<
      string,
      { total: number; pending: number; redeemed: number; revoked: number; expired: number }
    >();
    for (const inv of invites) {
      const bucket = inviteCountsByOrg.get(inv.org_id) || {
        total: 0,
        pending: 0,
        redeemed: 0,
        revoked: 0,
        expired: 0,
      };
      bucket.total += 1;
      if (inv.status === "pending") bucket.pending += 1;
      else if (inv.status === "redeemed") bucket.redeemed += 1;
      else if (inv.status === "revoked") bucket.revoked += 1;
      else if (inv.status === "expired") bucket.expired += 1;
      inviteCountsByOrg.set(inv.org_id, bucket);
    }

    const items = orgs.map((org) => {
      const sub = subByOrg.get(org.org_id);
      const city = decryptString(org.city_enc, { aad: org.org_id });
      const address = org.address_enc
        ? decryptNullableString(org.address_enc, { aad: org.org_id })
        : city;
      const approvalStatus =
        org.approval_status || (org.active === false ? "suspended" : "approved");
      const displayStatus = computeOrganizationDisplayStatus(org, sub);
      return {
        org_id: org.org_id,
        name: org.name,
        type: org.type,
        contact_person: decryptString(org.contact_person_enc, {
          aad: org.org_id,
        }),
        contact_position: org.contact_position_enc
          ? decryptNullableString(org.contact_position_enc, { aad: org.org_id })
          : null,
        contact_email: decryptString(org.contact_email_enc, {
          aad: org.org_id,
        }),
        phone: decryptString(org.phone_enc, { aad: org.org_id }),
        address: address || city,
        city,
        country: decryptString(org.country_enc, { aad: org.org_id }),
        approximate_employees: org.approximate_employees,
        website: decryptNullableString(org.website_enc, { aad: org.org_id }),
        description: org.description_enc
          ? decryptNullableString(org.description_enc, { aad: org.org_id })
          : null,
        registration_number: decryptNullableString(
          org.registration_number_enc,
          { aad: org.org_id },
        ),
        email_verified: Boolean(org.email_verified),
        active: Boolean(org.active),
        approval_status: approvalStatus,
        approval_note: org.approval_note ?? null,
        reviewed_at: org.reviewed_at ?? null,
        display_status: displayStatus,
        suspension_reason: org.suspension_reason ?? null,
        created_at: org.created_at,
        invitations_summary: inviteCountsByOrg.get(org.org_id) || {
          total: 0,
          pending: 0,
          redeemed: 0,
          revoked: 0,
          expired: 0,
        },
        subscription: sub
          ? {
              subscription_id: sub.subscription_id,
              plan_code: sub.plan_code,
              plan_name: sub.plan_name,
              pricing_model: sub.pricing_model ?? "fixed",
              computed_amount: sub.computed_amount ?? null,
              currency: sub.currency ?? "ETB",
              billing_period: sub.billing_period,
              status: sub.status,
              seats_purchased: sub.seat_limit,
              seats_used: sub.seats_used ?? 0,
              current_period_start: sub.current_period_start,
              current_period_end: sub.current_period_end,
            }
          : null,
      };
    });

    assertNoForbiddenOrgFields(items);
    res.status(200).json({ organizations: items });
  } catch (error) {
    console.error("Admin list organizations error:", error);
    res.status(500).json({ message: "Failed to load organizations." });
  }
}

export async function adminSuspendOrganization(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const orgId = String(req.params.orgId || "").trim();
    const reason =
      typeof req.body?.reason === "string"
        ? req.body.reason.trim().slice(0, 300)
        : "Suspended by SafeLink administrator.";

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }

    org.active = false;
    org.approval_status = "suspended";
    org.suspension_reason = reason;
    org.token_version = (org.token_version ?? 0) + 1;
    await org.save();

    const sub = await Subscription.findOne({ org_id: orgId });
    if (sub && sub.status !== "suspended") {
      sub.previous_status = sub.status;
      sub.status = "suspended";
      await sub.save();
      await writeAudit({
        actorId: adminId,
        action: "org.subscription_state_changed",
        targetType: "subscription",
        targetId: sub.subscription_id,
      });
    }

    await writeAudit({
      actorId: adminId,
      action: "org.suspended",
      targetType: "organization",
      targetId: orgId,
    });

    res.status(200).json({
      message: "Organization suspended and active sessions revoked.",
    });
  } catch (error) {
    console.error("Admin suspend organization error:", error);
    res.status(500).json({ message: "Failed to suspend organization." });
  }
}

export async function adminReactivateOrganization(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const orgId = String(req.params.orgId || "").trim();

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }

    org.active = true;
    org.approval_status = "approved";
    org.suspension_reason = null;
    await org.save();

    const sub = await Subscription.findOne({ org_id: orgId });
    if (sub && sub.status === "suspended") {
      const now = Date.now();
      const restored =
        sub.current_period_end && sub.current_period_end.getTime() > now
          ? "active"
          : sub.previous_status && sub.previous_status !== "suspended"
            ? sub.previous_status
            : "pending_payment";
      sub.status = restored;
      sub.previous_status = null;
      await sub.save();
      await writeAudit({
        actorId: adminId,
        action: "org.subscription_state_changed",
        targetType: "subscription",
        targetId: sub.subscription_id,
      });
    }

    await writeAudit({
      actorId: adminId,
      action: "org.reactivated",
      targetType: "organization",
      targetId: orgId,
    });

    res.status(200).json({
      message: "Organization reactivated successfully.",
    });
  } catch (error) {
    console.error("Admin reactivate organization error:", error);
    res.status(500).json({ message: "Failed to reactivate organization." });
  }
}

// ============================================================================
// ADMIN: PLAN MANAGEMENT
// ============================================================================

export async function adminListPlans(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    await ensureDefaultPlansSeeded();
    const plans = await Plan.find().sort({ sort_order: 1, code: 1 }).lean();
    res.status(200).json({ plans: plans.map(sanitizePlanForClient) });
  } catch (error) {
    console.error("Admin list plans error:", error);
    res.status(500).json({ message: "Failed to load plans." });
  }
}

export async function adminUpdatePlan(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    await ensureDefaultPlansSeeded();
    const code = String(req.params.code || "").trim().toLowerCase();

    const plan = await Plan.findOne({ code });
    if (!plan) {
      res.status(404).json({ message: "Plan not found." });
      return;
    }

    const {
      name,
      description,
      pricing_model,
      price_amount,
      price_display,
      currency,
      billing_period,
      duration_days,
      seat_limit,
      entitlements,
      active,
    } = req.body ?? {};

    if (typeof name === "string" && name.trim()) {
      plan.name = name.trim().slice(0, 120);
    }
    if (typeof description === "string") {
      plan.description = description.trim().slice(0, 500);
    }
    if (
      typeof pricing_model === "string" &&
      (PRICING_MODELS as readonly string[]).includes(pricing_model)
    ) {
      plan.pricing_model = pricing_model as PricingModel;
    }
    if (typeof currency === "string" && currency.trim()) {
      plan.currency = currency.trim().toUpperCase().slice(0, 10);
    }
    if (price_amount === null || price_amount === "") {
      plan.price_amount = null;
      plan.price_display =
        typeof price_display === "string" && price_display.trim()
          ? price_display.trim()
          : "SET_PRICE";
    } else if (price_amount !== undefined) {
      const numeric = Number(price_amount);
      if (!Number.isFinite(numeric) || numeric < 0) {
        res.status(400).json({ message: "Invalid price amount." });
        return;
      }
      plan.price_amount = numeric;
      plan.price_display =
        numeric > 0
          ? `${numeric} ${plan.currency || "ETB"}`
          : "SET_PRICE";
    } else if (typeof price_display === "string" && price_display.trim()) {
      plan.price_display = price_display.trim();
    }

    if (
      typeof billing_period === "string" &&
      (BILLING_PERIODS as readonly string[]).includes(billing_period)
    ) {
      plan.billing_period = billing_period as BillingPeriod;
    }
    if (duration_days === null || duration_days === "") {
      plan.duration_days = null;
    } else if (duration_days !== undefined) {
      const days = Number(duration_days);
      if (!Number.isInteger(days) || days < 1 || days > 1825) {
        res.status(400).json({ message: "Duration days must be between 1 and 1825." });
        return;
      }
      plan.duration_days = days;
    }
    if (seat_limit !== undefined) {
      const limit = Number(seat_limit);
      if (!Number.isInteger(limit) || limit < 1) {
        res.status(400).json({ message: "Seat limit must be at least 1." });
        return;
      }
      plan.seat_limit = limit;
    }
    if (Array.isArray(entitlements)) {
      const valid = entitlements.filter((e): e is PlanEntitlement =>
        (PLAN_ENTITLEMENTS as readonly string[]).includes(String(e)),
      );
      plan.entitlements = Array.from(new Set(valid));
    }
    if (typeof active === "boolean") {
      plan.active = active;
    }

    await plan.save();

    await writeAudit({
      actorId: adminId,
      action: "org.plan_updated",
      targetType: "plan",
      targetId: plan.code,
    });

    res.status(200).json({
      message: "Plan updated successfully.",
      plan: sanitizePlanForClient(plan),
    });
  } catch (error) {
    console.error("Admin update plan error:", error);
    res.status(500).json({ message: "Failed to update plan." });
  }
}

// ============================================================================
// ADMIN: PAYMENT REVIEW, ENCRYPTED PROOF SIGNED URLS, APPROVAL / REJECTION
// ============================================================================

export async function adminListOrgPayments(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const statusFilter =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const query: Record<string, unknown> = {};
    if (statusFilter) {
      query.status = statusFilter;
    }

    const [payments, orgs] = await Promise.all([
      Payment.find(query).sort({ created_at: -1 }).lean(),
      Organization.find().select("org_id name").lean(),
    ]);

    const orgNames = new Map<string, string>();
    for (const o of orgs) {
      orgNames.set(o.org_id, o.name);
    }

    const items = payments.map((p) => ({
      payment_id: p.payment_id,
      org_id: p.org_id,
      organization_name: orgNames.get(p.org_id) || p.org_id,
      subscription_id: p.subscription_id,
      plan_code: p.plan_code,
      provider: p.provider,
      amount: p.amount,
      amount_display: p.amount_display,
      currency: p.currency,
      status: p.status,
      transaction_reference: p.transaction_reference,
      has_proof: Boolean(p.proof_storage_key),
      proof_display_name: p.proof_display_name,
      proof_mime_type: p.proof_mime_type,
      notes: p.notes_enc
        ? decryptNullableString(p.notes_enc, { aad: p.payment_id })
        : null,
      reviewed_by_admin_id: p.reviewed_by_admin_id,
      reviewed_at: p.reviewed_at,
      rejection_reason: p.rejection_reason,
      created_at: p.created_at,
    }));

    assertNoForbiddenOrgFields(items);
    res.status(200).json({ payments: items });
  } catch (error) {
    console.error("Admin list org payments error:", error);
    res.status(500).json({ message: "Failed to load organization payments." });
  }
}

export async function adminGetPaymentProofSignedUrl(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id;
    if (!adminId) {
      res.status(401).json({ message: "Admin authentication required." });
      return;
    }

    const paymentId = String(req.params.paymentId || "").trim();
    const payment = await Payment.findOne({ payment_id: paymentId }).lean();
    if (!payment || !payment.proof_storage_key) {
      res.status(404).json({ message: "Payment proof not found." });
      return;
    }

    const signed = signPaymentProofToken({
      payment_id: payment.payment_id,
      admin_id: adminId,
    });

    res.status(200).json({
      url: `/api/admin/organizations/payments/proof/stream?token=${encodeURIComponent(signed.token)}`,
      expires_at: signed.expires_at,
      expires_in_seconds: signed.expires_in_seconds,
      mime_type: payment.proof_mime_type,
      display_name: payment.proof_display_name,
    });
  } catch (error) {
    console.error("Get payment proof signed URL error:", error);
    res.status(500).json({ message: "Failed to generate proof link." });
  }
}

export async function adminStreamPaymentProof(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const token =
      typeof req.query.token === "string" ? req.query.token.trim() : "";
    const verification = verifyPaymentProofToken(token);
    if (!verification.valid) {
      res.status(401).json({
        message: verification.expired
          ? "Payment proof link has expired."
          : "Invalid payment proof link.",
      });
      return;
    }

    const payment = await Payment.findOne({
      payment_id: verification.payload.payment_id,
    }).lean();
    if (!payment || !payment.proof_storage_key) {
      res.status(404).json({ message: "Payment proof not found." });
      return;
    }

    const decryptedBuffer = await downloadDecryptedPaymentProof(
      payment.proof_storage_key,
      payment.payment_id,
    );

    res.setHeader(
      "Content-Type",
      payment.proof_mime_type || "application/octet-stream",
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${(payment.proof_display_name || "proof").replace(/"/g, "")}"`,
    );
    res.status(200).send(decryptedBuffer);
  } catch (error) {
    console.error("Stream payment proof error:", error);
    res.status(500).json({ message: "Failed to stream payment proof." });
  }
}

export async function adminApprovePayment(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const paymentId = String(req.params.paymentId || "").trim();

    const payment = await Payment.findOne({ payment_id: paymentId });
    if (!payment) {
      res.status(404).json({ message: "Payment not found." });
      return;
    }

    if (payment.status === "approved") {
      res.status(200).json({
        message: "Payment is already approved (idempotent).",
        payment_id: payment.payment_id,
        status: payment.status,
      });
      return;
    }

    if (payment.status === "rejected") {
      res.status(409).json({
        message: "A rejected payment cannot be approved. Ask the organization to submit a new payment.",
      });
      return;
    }

    payment.status = "approved";
    payment.reviewed_by_admin_id = adminId;
    payment.reviewed_at = new Date();
    payment.rejection_reason = null;
    await payment.save();

    await activateSubscriptionForApprovedPayment(payment, adminId);

    await writeAudit({
      actorId: adminId,
      action: "org.payment_approved",
      targetType: "payment",
      targetId: payment.payment_id,
    });

    res.status(200).json({
      message: "Payment approved and organization subscription activated.",
      payment_id: payment.payment_id,
      status: payment.status,
    });
  } catch (error) {
    console.error("Admin approve payment error:", error);
    res.status(500).json({ message: "Failed to approve payment." });
  }
}

export async function adminRejectPayment(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const paymentId = String(req.params.paymentId || "").trim();
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 300)
        : "Bank transfer proof could not be verified.";

    const payment = await Payment.findOne({ payment_id: paymentId });
    if (!payment) {
      res.status(404).json({ message: "Payment not found." });
      return;
    }

    if (payment.status === "rejected") {
      res.status(200).json({
        message: "Payment is already rejected (idempotent).",
        payment_id: payment.payment_id,
        status: payment.status,
      });
      return;
    }

    if (payment.status === "approved") {
      res.status(409).json({
        message: "An approved payment cannot be rejected.",
      });
      return;
    }

    payment.status = "rejected";
    payment.reviewed_by_admin_id = adminId;
    payment.reviewed_at = new Date();
    payment.rejection_reason = reason;
    await payment.save();

    await Invoice.updateMany(
      { payment_id: payment.payment_id },
      { $set: { status: "rejected" } },
    ).catch(() => {});

    await writeAudit({
      actorId: adminId,
      action: "org.payment_rejected",
      targetType: "payment",
      targetId: payment.payment_id,
    });

    res.status(200).json({
      message: "Payment rejected.",
      payment_id: payment.payment_id,
      status: payment.status,
    });
  } catch (error) {
    console.error("Admin reject payment error:", error);
    res.status(500).json({ message: "Failed to reject payment." });
  }
}

export async function adminRunOrgAggregateJob(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const result = await runOrgAggregateBatchJob({ actorId: adminId });
    res.status(200).json({
      message: "Organization aggregate batch job completed.",
      result,
    });
  } catch (error) {
    console.error("Admin run org aggregate job error:", error);
    res.status(500).json({ message: "Failed to run aggregate batch job." });
  }
}


export async function adminApproveOrganization(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const orgId = String(req.params.orgId || "").trim();
    const note =
      typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) : null;

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }

    org.approval_status = "approved";
    org.approval_note = note;
    org.reviewed_by_admin_id = adminId;
    org.reviewed_at = new Date();
    org.active = true;
    org.suspension_reason = null;
    await org.save();

    await writeAudit({
      actorId: adminId,
      action: "org.approved",
      targetType: "organization",
      targetId: orgId,
    });

    res.status(200).json({
      message: "Organization approved. It can now activate its subscription and invite employees.",
      org_id: org.org_id,
      approval_status: org.approval_status,
    });
  } catch (error) {
    console.error("Admin approve organization error:", error);
    res.status(500).json({ message: "Failed to approve organization." });
  }
}

export async function adminRejectOrganization(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const orgId = String(req.params.orgId || "").trim();
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 500)
        : "Application did not meet SafePath verification requirements.";

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }

    org.approval_status = "rejected";
    org.approval_note = reason;
    org.reviewed_by_admin_id = adminId;
    org.reviewed_at = new Date();
    org.token_version = (org.token_version ?? 0) + 1;
    await org.save();

    await writeAudit({
      actorId: adminId,
      action: "org.rejected",
      targetType: "organization",
      targetId: orgId,
    });

    res.status(200).json({
      message: "Organization application rejected.",
      org_id: org.org_id,
      approval_status: org.approval_status,
    });
  } catch (error) {
    console.error("Admin reject organization error:", error);
    res.status(500).json({ message: "Failed to reject organization." });
  }
}

export async function adminRequestOrganizationInfo(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const orgId = String(req.params.orgId || "").trim();
    const message =
      typeof req.body?.message === "string" && req.body.message.trim()
        ? req.body.message.trim().slice(0, 500)
        : "Please update your organization registration details for verification.";

    const org = await Organization.findOne({ org_id: orgId });
    if (!org) {
      res.status(404).json({ message: "Organization not found." });
      return;
    }

    org.approval_status = "info_requested";
    org.approval_note = message;
    org.reviewed_by_admin_id = adminId;
    org.reviewed_at = new Date();
    await org.save();

    await writeAudit({
      actorId: adminId,
      action: "org.info_requested",
      targetType: "organization",
      targetId: orgId,
    });

    res.status(200).json({
      message: "Additional information requested from organization.",
      org_id: org.org_id,
      approval_status: org.approval_status,
    });
  } catch (error) {
    console.error("Admin request org info error:", error);
    res.status(500).json({ message: "Failed to request additional information." });
  }
}

export async function adminCreatePlan(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    await ensureDefaultPlansSeeded();

    const {
      code,
      name,
      description = "",
      pricing_model = "fixed",
      price_amount = null,
      currency = "ETB",
      billing_period = "monthly",
      duration_days = null,
      seat_limit = 50,
      entitlements = ["employee_access", "awareness_resources"],
      active = true,
    } = req.body ?? {};

    const cleanCode =
      typeof code === "string"
        ? code.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "")
        : "";
    if (!cleanCode || typeof name !== "string" || !name.trim()) {
      res.status(400).json({ message: "Plan code and plan name are required." });
      return;
    }

    const exists = await Plan.findOne({ code: cleanCode }).lean();
    if (exists) {
      res.status(409).json({ message: "A plan with this code already exists." });
      return;
    }

    const resolvedPricingModel: PricingModel =
      pricing_model === "per_employee" ? "per_employee" : "fixed";
    const resolvedPeriod: BillingPeriod = (
      BILLING_PERIODS as readonly string[]
    ).includes(billing_period)
      ? (billing_period as BillingPeriod)
      : "monthly";
    const resolvedCurrency =
      typeof currency === "string" && currency.trim()
        ? currency.trim().toUpperCase().slice(0, 10)
        : "ETB";

    let parsedPrice: number | null = null;
    if (price_amount !== null && price_amount !== undefined && price_amount !== "") {
      const numeric = Number(price_amount);
      if (!Number.isFinite(numeric) || numeric < 0) {
        res.status(400).json({ message: "Invalid price amount." });
        return;
      }
      parsedPrice = numeric;
    }

    const parsedLimit = Number(seat_limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
      res.status(400).json({ message: "Employee limit must be at least 1." });
      return;
    }

    const validEntitlements = Array.isArray(entitlements)
      ? Array.from(
          new Set(
            entitlements.filter((e): e is PlanEntitlement =>
              (PLAN_ENTITLEMENTS as readonly string[]).includes(String(e)),
            ),
          ),
        )
      : ["employee_access", "awareness_resources"];

    const parsedDuration =
      duration_days !== null && duration_days !== undefined && duration_days !== ""
        ? Number(duration_days)
        : null;

    const created = await Plan.create({
      code: cleanCode,
      name: name.trim().slice(0, 120),
      description:
        typeof description === "string" ? description.trim().slice(0, 500) : "",
      pricing_model: resolvedPricingModel,
      price_amount: parsedPrice,
      price_display:
        parsedPrice !== null && parsedPrice > 0
          ? `${parsedPrice} ${resolvedCurrency}`
          : "SET_PRICE",
      currency: resolvedCurrency,
      billing_period: resolvedPeriod,
      duration_days:
        parsedDuration && Number.isInteger(parsedDuration) && parsedDuration >= 1
          ? parsedDuration
          : null,
      seat_limit: parsedLimit,
      entitlements: validEntitlements,
      active: Boolean(active),
      sort_order: 10,
    });

    await writeAudit({
      actorId: adminId,
      action: "org.plan_created",
      targetType: "plan",
      targetId: created.code,
    });

    res.status(201).json({
      message: "Subscription plan created.",
      plan: sanitizePlanForClient(created),
    });
  } catch (error) {
    console.error("Admin create plan error:", error);
    res.status(500).json({ message: "Failed to create plan." });
  }
}

export async function adminListOrgInvoices(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const [invoices, orgs] = await Promise.all([
      Invoice.find().sort({ issued_at: -1 }).lean(),
      Organization.find().select("org_id name").lean(),
    ]);
    const orgNames = new Map<string, string>();
    for (const o of orgs) orgNames.set(o.org_id, o.name);

    const items = invoices.map((inv: any) => ({
      invoice_id: inv.invoice_id,
      org_id: inv.org_id,
      organization_name: orgNames.get(inv.org_id) || inv.org_id,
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
    }));

    assertNoForbiddenOrgFields(items);
    res.status(200).json({ invoices: items });
  } catch (error) {
    console.error("Admin list org invoices error:", error);
    res.status(500).json({ message: "Failed to load invoices." });
  }
}
