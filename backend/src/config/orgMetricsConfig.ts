export type StatsRefreshCadence = "weekly" | "monthly";

export const ALLOWED_ORG_METRICS = [
  "seats_purchased",
  "invitations_sent",
  "accounts_activated",
  "awareness_views_by_topic",
  "training_completion_rate",
  "overall_engagement",
] as const;

export type AllowedOrgMetric = (typeof ALLOWED_ORG_METRICS)[number];

/**
 * Fields that MUST NEVER appear in any organization-facing API response.
 * Used by response guards and automated leak-detection tests.
 */
export const FORBIDDEN_ORG_RESPONSE_FIELDS = [
  "safelink_id",
  "account_id",
  "user_id",
  "session_id",
  "conversation_id",
  "report_id",
  "reference_number",
  "employee_id",
  "employee_id_hash",
  "invite_id",
  "token_hash",
  "email_enc",
  "email_hash",
  "org_ref_enc",
  "reports_count",
  "urgent_reports_count",
  "advisor_chats_count",
  "voice_notes_count",
  "evidence_count",
  "screening_results",
  "advisor_types",
] as const;

export function getOrgMinGroupSize(): number {
  const raw = Number(process.env.ORG_MIN_GROUP_SIZE || 10);
  return Number.isFinite(raw) && raw >= 2 ? Math.floor(raw) : 10;
}

export function getOrgStatsRefreshCadence(): StatsRefreshCadence {
  const raw = (process.env.ORG_STATS_REFRESH_CADENCE || "weekly")
    .trim()
    .toLowerCase();
  return raw === "monthly" ? "monthly" : "weekly";
}

export function getOrgInviteExpiryDays(): number {
  const raw = Number(process.env.ORG_INVITE_EXPIRY_DAYS || 14);
  return Number.isFinite(raw) && raw >= 1 && raw <= 90 ? Math.floor(raw) : 14;
}

/**
 * Returns a coarse ISO week ("YYYY-Www") or month ("YYYY-MM") label.
 * Never returns day-level or finer granularity.
 */
export function getCoarsePeriodLabel(
  date: Date = new Date(),
  cadence: StatsRefreshCadence = getOrgStatsRefreshCadence(),
): string {
  const year = date.getUTCFullYear();
  if (cadence === "monthly") {
    const month = String(date.getUTCMonth() + 1).padStart(2, "0");
    return `${year}-${month}`;
  }
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const dayOfYear =
    Math.floor((date.getTime() - jan1.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  const week = Math.min(53, Math.max(1, Math.ceil(dayOfYear / 7)));
  return `${year}-W${String(week).padStart(2, "0")}`;
}
