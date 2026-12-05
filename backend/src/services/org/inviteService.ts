import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { Organization } from "../../models/Organization";
import {
  OrganizationInvite,
  type InviteMethod,
} from "../../models/OrganizationInvite";
import { Subscription, type ISubscription } from "../../models/Subscription";
import {
  getCoarsePeriodLabel,
  getOrgInviteExpiryDays,
} from "../../config/orgMetricsConfig";
import {
  computeBlindIndex,
  encryptString,
} from "../crypto/encryptionService";

export function hashInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
}

export function hashEmployeeId(orgId: string, rawEmployeeId: string): string {
  return computeBlindIndex(`${orgId.trim().toUpperCase()}:${rawEmployeeId.trim().toUpperCase()}`);
}

export function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function generateHighEntropyToken(): string {
  return randomBytes(24).toString("base64url");
}

export function generateInviteId(): string {
  return `INV-${randomBytes(8).toString("hex").toUpperCase()}`;
}

export function computeInviteExpiryDate(days?: number): Date {
  const effectiveDays =
    typeof days === "number" && days >= 1 && days <= 90
      ? Math.floor(days)
      : getOrgInviteExpiryDays();
  return new Date(Date.now() + effectiveDays * 24 * 60 * 60 * 1000);
}

/**
 * Marks expired invites as expired and deletes encrypted email addresses immediately.
 */
export async function expireStaleInvites(orgId?: string): Promise<number> {
  const now = new Date();
  const filter: Record<string, unknown> = {
    status: "pending",
    expires_at: { $lte: now },
  };
  if (orgId) {
    filter.org_id = orgId;
  }

  const res = await OrganizationInvite.updateMany(filter, {
    $set: {
      status: "expired",
      email_enc: null,
      email_hash: null,
    },
  });

  return res.modifiedCount ?? 0;
}

export interface InviteLookupInput {
  inviteToken?: string;
  orgCode?: string;
  employeeId?: string;
}

export interface ValidatedInviteContext {
  valid: true;
  orgId: string;
  orgName: string;
  inviteId: string;
  method: InviteMethod;
  subscription: ISubscription;
}

/**
 * Validates an invite token or (orgCode + employeeId) without redeeming it.
 * Uses constant-time hash comparisons and deletes expired invited emails.
 */
export async function validateInviteForRedemption(
  input: InviteLookupInput,
): Promise<ValidatedInviteContext | { valid: false }> {
  await expireStaleInvites();
  const now = new Date();

  let candidate: any = null;
  let expectedHex = "";
  let actualHex = "";

  if (typeof input.inviteToken === "string" && input.inviteToken.trim()) {
    expectedHex = hashInviteToken(input.inviteToken);
    candidate = await OrganizationInvite.findOne({
      token_hash: expectedHex,
      method: { $in: ["email", "link"] },
    }).lean();
    actualHex = candidate?.token_hash ?? "";
  } else if (
    typeof input.orgCode === "string" &&
    input.orgCode.trim() &&
    typeof input.employeeId === "string" &&
    input.employeeId.trim()
  ) {
    const normalizedOrg = input.orgCode.trim().toUpperCase();
    expectedHex = hashEmployeeId(normalizedOrg, input.employeeId);
    candidate = await OrganizationInvite.findOne({
      org_id: normalizedOrg,
      method: "employee_id",
      employee_id_hash: expectedHex,
      status: "pending",
    }).lean();
    actualHex = candidate?.employee_id_hash ?? "";
  } else {
    return { valid: false };
  }

  if (!candidate || !safeEqualHex(expectedHex, actualHex)) {
    return { valid: false };
  }

  if (
    candidate.status !== "pending" ||
    new Date(candidate.expires_at).getTime() <= now.getTime() ||
    candidate.uses_count >= candidate.max_uses
  ) {
    if (
      candidate.status === "pending" &&
      new Date(candidate.expires_at).getTime() <= now.getTime()
    ) {
      await OrganizationInvite.updateOne(
        { invite_id: candidate.invite_id },
        { $set: { status: "expired", email_enc: null, email_hash: null } },
      );
    }
    return { valid: false };
  }

  const [org, sub] = await Promise.all([
    Organization.findOne({ org_id: candidate.org_id })
      .select("org_id name active")
      .lean(),
    Subscription.findOne({ org_id: candidate.org_id }),
  ]);

  if (!org || !org.active || !sub) {
    return { valid: false };
  }

  if (
    sub.status !== "active" ||
    !sub.current_period_end ||
    sub.current_period_end.getTime() <= now.getTime()
  ) {
    return { valid: false };
  }

  if (sub.seats_used >= sub.seat_limit) {
    return { valid: false };
  }

  return {
    valid: true,
    orgId: org.org_id,
    orgName: org.name,
    inviteId: candidate.invite_id,
    method: candidate.method,
    subscription: sub,
  };
}

export interface ClaimedMembershipPayload {
  org_ref_enc: string;
  access_epoch: number;
  period_start: Date;
  period_end: Date;
  joined_coarse: string;
}

/**
 * Atomically enforces seat limit and consumes an invitation WITHOUT creating any
 * link between the invitation record and the employee's SafeLink account.
 */
export async function claimSeatAndInviteAtomically(params: {
  orgId: string;
  inviteId: string;
  method: InviteMethod;
  safelinkId: string;
  skipSeatIncrement?: boolean;
}): Promise<
  | {
      ok: true;
      membership: ClaimedMembershipPayload;
      claimedSeat: boolean;
      previousInviteStatus: string;
    }
  | { ok: false }
> {
  const now = new Date();
  let updatedSub: ISubscription | null = null;
  let claimedSeat = false;

  if (!params.skipSeatIncrement) {
    updatedSub = await Subscription.findOneAndUpdate(
      {
        org_id: params.orgId,
        status: "active",
        current_period_end: { $gt: now },
        $expr: { $lt: ["$seats_used", "$seat_limit"] },
      },
      { $inc: { seats_used: 1 } },
      { new: true },
    );
    if (!updatedSub) {
      return { ok: false };
    }
    claimedSeat = true;
  } else {
    updatedSub = await Subscription.findOne({
      org_id: params.orgId,
      status: "active",
      current_period_end: { $gt: now },
    });
    if (!updatedSub) {
      return { ok: false };
    }
  }

  const claimedInvite = await OrganizationInvite.findOneAndUpdate(
    {
      invite_id: params.inviteId,
      org_id: params.orgId,
      status: "pending",
      expires_at: { $gt: now },
      $expr: { $lt: ["$uses_count", "$max_uses"] },
    },
    { $inc: { uses_count: 1 } },
    { new: true },
  );

  if (!claimedInvite) {
    if (claimedSeat) {
      await Subscription.updateOne(
        { org_id: params.orgId, seats_used: { $gt: 0 } },
        { $inc: { seats_used: -1 } },
      );
    }
    return { ok: false };
  }

  const shouldFinalize =
    claimedInvite.method !== "link" ||
    claimedInvite.uses_count >= claimedInvite.max_uses;

  if (shouldFinalize) {
    // Delete any encrypted email immediately when redeemed; store NO account_id or precise timestamp.
    await OrganizationInvite.updateOne(
      { invite_id: params.inviteId },
      {
        $set: {
          status: "redeemed",
          email_enc: null,
          email_hash: null,
        },
      },
    );
  }

  const periodStart = updatedSub.current_period_start ?? now;
  const periodEnd = updatedSub.current_period_end ?? now;

  return {
    ok: true,
    claimedSeat,
    previousInviteStatus: "pending",
    membership: {
      org_ref_enc: encryptString(params.orgId, params.safelinkId),
      access_epoch: updatedSub.access_epoch,
      period_start: periodStart,
      period_end: periodEnd,
      joined_coarse: getCoarsePeriodLabel(now, "monthly"),
    },
  };
}

export async function rollbackSeatAndInviteClaim(params: {
  orgId: string;
  inviteId: string;
  claimedSeat: boolean;
}): Promise<void> {
  if (params.claimedSeat) {
    await Subscription.updateOne(
      { org_id: params.orgId, seats_used: { $gt: 0 } },
      { $inc: { seats_used: -1 } },
    ).catch(() => {});
  }
  await OrganizationInvite.updateOne(
    { invite_id: params.inviteId, uses_count: { $gt: 0 } },
    {
      $inc: { uses_count: -1 },
      $set: { status: "pending" },
    },
  ).catch(() => {});
}
