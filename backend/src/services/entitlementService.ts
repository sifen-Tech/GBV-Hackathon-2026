import type { PlanEntitlement } from "../models/Plan";
import { Session } from "../models/Session";
import { Organization } from "../models/Organization";
import { Subscription } from "../models/Subscription";
import { decryptString } from "./crypto/encryptionService";

export interface SurvivorEntitlementStatus {
  has_org_membership: boolean;
  status: "none" | "active" | "lapsed";
  entitlements: PlanEntitlement[];
  plan_name: string | null;
  period_end_coarse: string | null;
  core_services_available: true;
}

/**
 * Internal entitlement resolver for survivors.
 * Reads encrypted `org_membership.org_ref_enc` and verifies active subscription & access_epoch.
 * Never exposes `org_id` to survivor-facing or organization-facing statistics.
 */
export async function getEntitlementsForSurvivor(
  safelinkId: string,
): Promise<SurvivorEntitlementStatus> {
  const session = await Session.findOne({ safelink_id: safelinkId })
    .select("safelink_id org_membership")
    .lean();

  if (!session?.org_membership?.org_ref_enc) {
    return {
      has_org_membership: false,
      status: "none",
      entitlements: [],
      plan_name: null,
      period_end_coarse: null,
      core_services_available: true,
    };
  }

  let orgId = "";
  try {
    orgId = decryptString(session.org_membership.org_ref_enc, {
      aad: safelinkId,
      allowLegacyPlaintext: false,
    });
  } catch {
    return {
      has_org_membership: false,
      status: "none",
      entitlements: [],
      plan_name: null,
      period_end_coarse: null,
      core_services_available: true,
    };
  }

  const [org, sub] = await Promise.all([
    Organization.findOne({ org_id: orgId }).select("active").lean(),
    Subscription.findOne({ org_id: orgId })
      .select("status plan_name entitlements current_period_end access_epoch")
      .lean(),
  ]);

  const now = Date.now();
  const epochMatches =
    Boolean(sub) &&
    session.org_membership.access_epoch === sub!.access_epoch;
  const subActive =
    Boolean(org?.active) &&
    Boolean(sub) &&
    sub!.status === "active" &&
    epochMatches &&
    Boolean(sub!.current_period_end) &&
    new Date(sub!.current_period_end!).getTime() > now &&
    new Date(session.org_membership.period_end).getTime() > now;

  if (!subActive || !sub) {
    return {
      has_org_membership: true,
      status: "lapsed",
      entitlements: [],
      plan_name: sub?.plan_name ?? null,
      period_end_coarse: sub?.current_period_end
        ? new Date(sub.current_period_end).toISOString().slice(0, 7)
        : null,
      core_services_available: true,
    };
  }

  return {
    has_org_membership: true,
    status: "active",
    entitlements: Array.isArray(sub.entitlements)
      ? (sub.entitlements as PlanEntitlement[])
      : [],
    plan_name: sub.plan_name,
    period_end_coarse: sub.current_period_end
      ? new Date(sub.current_period_end).toISOString().slice(0, 7)
      : null,
    core_services_available: true,
  };
}

/**
 * Internal-only helper to resolve an active survivor's org_id strictly for writing
 * anonymous OrgContentEvent rows (with NO safelink_id stored).
 */
export async function resolveActiveOrgIdForEvent(
  safelinkId: string,
): Promise<string | null> {
  const session = await Session.findOne({ safelink_id: safelinkId })
    .select("safelink_id org_membership")
    .lean();

  if (!session?.org_membership?.org_ref_enc) return null;

  let orgId = "";
  try {
    orgId = decryptString(session.org_membership.org_ref_enc, {
      aad: safelinkId,
      allowLegacyPlaintext: false,
    });
  } catch {
    return null;
  }

  const [org, sub] = await Promise.all([
    Organization.findOne({ org_id: orgId }).select("active").lean(),
    Subscription.findOne({ org_id: orgId })
      .select("status current_period_end access_epoch")
      .lean(),
  ]);

  if (
    !org?.active ||
    !sub ||
    sub.status !== "active" ||
    sub.access_epoch !== session.org_membership.access_epoch ||
    !sub.current_period_end ||
    new Date(sub.current_period_end).getTime() <= Date.now()
  ) {
    return null;
  }

  return orgId;
}

export async function isSurvivorAlreadyActiveInOrg(
  safelinkId: string,
  orgId: string,
  currentEpoch: number,
): Promise<boolean> {
  const session = await Session.findOne({ safelink_id: safelinkId })
    .select("safelink_id org_membership")
    .lean();
  if (!session?.org_membership?.org_ref_enc) return false;
  try {
    const decrypted = decryptString(session.org_membership.org_ref_enc, {
      aad: safelinkId,
      allowLegacyPlaintext: false,
    });
    return (
      decrypted === orgId &&
      session.org_membership.access_epoch === currentEpoch &&
      new Date(session.org_membership.period_end).getTime() > Date.now()
    );
  } catch {
    return false;
  }
}
