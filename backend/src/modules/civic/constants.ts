export const ROLES = ["user", "creator", "caseworker", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const VIDEO_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "unpublished",
] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export const CIVIC_REPORT_STATUSES = [
  "received",
  "under_review",
  "needs_info",
  "verified",
  "closed",
] as const;
export type CivicReportStatus = (typeof CIVIC_REPORT_STATUSES)[number];

export const AUDIT_ACTIONS = [
  "video.approve",
  "video.reject",
  "video.unpublish",
  "creator.approve",
  "creator.revoke",
  "civic.status_change",
  "justice.publish",
  "justice.unpublish",
  "role.change",
  "org.registered",
  "org.email_verified",
  "org.plan_chosen",
  "org.payment_submitted",
  "org.payment_approved",
  "org.payment_rejected",
  "org.subscription_state_changed",
  "org.invitations_created",
  "org.invitations_revoked",
  "org.access_reset",
  "org.suspended",
  "org.reactivated",
  "org.aggregate_job_run",
  "org.plan_updated",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const CIVIC_REPORT_CATEGORIES = [
  "bribery",
  "embezzlement",
  "abuse_of_power",
  "procurement_fraud",
  "nepotism",
  "rights_violation",
  "other",
] as const;
export type CivicReportCategory = (typeof CIVIC_REPORT_CATEGORIES)[number];
