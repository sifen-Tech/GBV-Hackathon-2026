import axios from "axios";
import { API_BASE_URL, API_ROOT } from "./apiConfig";
import { getAuthToken } from "../services/auth";
import type {
  ConfidentialProfileData,
  RegisterAnonymousResponse,
  RegisterConfidentialPayload,
  RegisterConfidentialResponse,
} from "./authApi";
import type { Language } from "../types/session";

const orgAxios = axios.create({
  baseURL: API_ROOT,
  withCredentials: true,
});

function authHeader(token?: string) {
  const active = token || getAuthToken();
  return active ? { Authorization: `Bearer ${active}` } : {};
}

export type OrganizationType =
  | "ngo"
  | "company"
  | "hospital"
  | "university"
  | "government_body"
  | "other";

export type PlanEntitlement =
  | "employee_access"
  | "awareness_resources"
  | "training"
  | "organizational_reports"
  | "additional_training"
  | "analytics"
  | "dedicated_org_support";

export interface PlanItem {
  code: string;
  name: string;
  description: string;
  pricing_model: "fixed" | "per_employee";
  price_amount: number | null;
  price_display: string;
  currency: string;
  billing_period: "monthly" | "quarterly" | "annual";
  duration_days: number | null;
  seat_limit: number;
  entitlements: PlanEntitlement[];
  active: boolean;
  sort_order: number;
}

export type OrganizationApprovalStatus =
  | "pending_approval"
  | "approved"
  | "rejected"
  | "info_requested"
  | "suspended";

export interface OrganizationProfile {
  org_id: string;
  org_code: string;
  name: string;
  type: OrganizationType;
  contact_person: string;
  contact_position?: string | null;
  contact_email: string;
  email_verified: boolean;
  phone: string;
  address?: string;
  city: string;
  country: string;
  approximate_employees: number;
  website: string | null;
  description?: string | null;
  registration_number: string | null;
  active: boolean;
  approval_status?: OrganizationApprovalStatus;
  approval_note?: string | null;
  display_status?: string;
  reviewed_at?: string | null;
  privacy_agreement_accepted_at: string;
  created_at: string;
}

export interface OrganizationSubscription {
  subscription_id: string;
  plan_code: string;
  plan_name: string;
  pricing_model?: "fixed" | "per_employee";
  unit_price?: number | null;
  computed_amount?: number | null;
  currency?: string;
  seat_count_billed?: number;
  billing_period: "monthly" | "quarterly" | "annual";
  status:
    | "pending_payment"
    | "active"
    | "past_due"
    | "expired"
    | "suspended";
  seats_purchased: number;
  seats_used?: number;
  entitlements: PlanEntitlement[];
  current_period_start: string | null;
  current_period_end: string | null;
  access_epoch: number;
}

export interface OrganizationInvoiceItem {
  invoice_id: string;
  org_id?: string;
  organization_name?: string;
  payment_id: string;
  plan_code: string;
  plan_name: string;
  pricing_model: "fixed" | "per_employee";
  employee_count: number;
  amount: number | null;
  amount_display: string;
  currency: string;
  status: "pending" | "paid" | "rejected" | "demo_pending";
  is_demo: boolean;
  issued_at: string;
  paid_at: string | null;
  period_start: string | null;
  period_end: string | null;
}

export interface SuppressedMetric {
  value: number | null;
  suppressed: boolean;
  display: string;
}

export interface OrganizationOverviewResponse {
  organization: OrganizationProfile;
  subscription: OrganizationSubscription | null;
  seat_summary: {
    seats_purchased: number;
    seats_used?: number;
    accounts_activated: SuppressedMetric;
    batch_period: string | null;
    refresh_cadence: "weekly" | "monthly";
  };
  privacy_notice: string;
  dedicated_support_contact: {
    available: boolean;
    channel?: string;
    contact_email?: string;
    note?: string;
  };
}

export interface OrganizationPaymentItem {
  payment_id: string;
  plan_code: string;
  provider: "manual_bank_transfer" | "gateway_stub";
  amount: number | null;
  amount_display: string;
  currency: string;
  status: "pending_review" | "approved" | "rejected" | "webhook_pending";
  transaction_reference: string;
  proof_display_name: string | null;
  rejection_reason: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface OrgAggregateSnapshot {
  cadence: "weekly" | "monthly";
  period_label: string;
  min_group_size: number;
  suppressed_all: boolean;
  seats_purchased: number;
  invitations_sent: SuppressedMetric;
  accounts_activated: SuppressedMetric;
  awareness_views_by_topic: Array<{
    topic: string;
    views: SuppressedMetric;
  }>;
  training_completion_rate: {
    value: number | null;
    suppressed: boolean;
    display: string;
    status: "coming_soon" | "available";
  };
  overall_engagement: {
    tier: "low" | "moderate" | "high" | "suppressed";
    score_rounded: number | null;
    suppressed: boolean;
    display: string;
  };
  batch_computed_period: string;
}

export interface OrgStatisticsResponse {
  plan_name: string;
  cadence: "weekly" | "monthly";
  analytics_enabled: boolean;
  min_group_size: number;
  latest: OrgAggregateSnapshot | null;
  history: OrgAggregateSnapshot[];
  privacy_note: string;
}

export interface SurvivorEntitlementsResponse {
  has_org_membership: boolean;
  status: "none" | "active" | "lapsed";
  entitlements: PlanEntitlement[];
  plan_name: string | null;
  period_end_coarse: string | null;
  core_services_available: boolean;
}

export async function fetchPublicPlans(): Promise<PlanItem[]> {
  const res = await orgAxios.get<{ plans: PlanItem[] }>("/organizations/plans");
  return res.data.plans;
}

export async function registerOrganizationAccount(payload: {
  name: string;
  type: OrganizationType;
  contact_person: string;
  contact_position?: string;
  contact_email: string;
  phone: string;
  address?: string;
  city?: string;
  country: string;
  approximate_employees: number;
  website?: string;
  description?: string;
  registration_number?: string;
  password: string;
  confirm_password: string;
  privacy_agreement_accepted: boolean;
  plan_code: string;
}) {
  const res = await orgAxios.post("/organizations/register", payload);
  return res.data as {
    message: string;
    token: string;
    role: "organization";
    id: string;
    verification_email_sent: boolean;
    organization: OrganizationProfile;
    subscription: OrganizationSubscription;
  };
}

export async function verifyOrganizationEmailCode(code: string, token?: string) {
  const res = await orgAxios.post(
    "/organizations/verify-email",
    { code },
    { headers: authHeader(token) },
  );
  return res.data as { message: string; email_verified: boolean };
}

export async function resendOrganizationEmailCode(token?: string) {
  const res = await orgAxios.post(
    "/organizations/resend-verification",
    {},
    { headers: authHeader(token) },
  );
  return res.data as { message: string };
}

export async function fetchOrgOverview(): Promise<OrganizationOverviewResponse> {
  const res = await orgAxios.get<OrganizationOverviewResponse>(
    "/organizations/me/overview",
    { headers: authHeader() },
  );
  return res.data;
}

export async function updateOrgSettings(updates: {
  contact_person?: string;
  contact_position?: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  approximate_employees?: number;
  website?: string;
  description?: string;
  registration_number?: string;
  resubmit_for_approval?: boolean;
}) {
  const res = await orgAxios.patch("/organizations/me/settings", updates, {
    headers: authHeader(),
  });
  return res.data as { message: string; organization: OrganizationProfile };
}

export async function selectOrgPlan(plan_code: string) {
  const res = await orgAxios.post(
    "/organizations/me/plan",
    { plan_code },
    { headers: authHeader() },
  );
  return res.data as { message: string; subscription: OrganizationSubscription };
}

export async function fetchOrgPayments() {
  const res = await orgAxios.get<{
    bank_instructions: {
      bank_name: string;
      account_name: string;
      account_number: string;
    };
    payments: OrganizationPaymentItem[];
    invoices?: OrganizationInvoiceItem[];
  }>("/organizations/me/payments", { headers: authHeader() });
  return res.data;
}

export async function submitOrgPayment(params: {
  plan_code: string;
  provider: "manual_bank_transfer" | "gateway_stub";
  transaction_reference: string;
  notes?: string;
  idempotency_key: string;
  proofFile?: File | null;
}) {
  const formData = new FormData();
  formData.append("plan_code", params.plan_code);
  formData.append("provider", params.provider);
  formData.append("transaction_reference", params.transaction_reference);
  formData.append("idempotency_key", params.idempotency_key);
  if (params.notes) formData.append("notes", params.notes);
  if (params.proofFile) formData.append("proof", params.proofFile);

  const res = await orgAxios.post("/organizations/me/payments", formData, {
    headers: {
      ...authHeader(),
    },
  });
  return res.data as {
    message: string;
    duplicate: boolean;
    payment: OrganizationPaymentItem;
  };
}

export interface OrgInvitationSummaryResponse {
  org_code: string;
  email_verified: boolean;
  approval_status?: OrganizationApprovalStatus;
  subscription_status: string;
  seats_purchased: number;
  seats_used?: number;
  approximate_employees?: number;
  invitations_sent_total: number;
  pending_count?: number;
  redeemed_count?: number;
  revoked_count?: number;
  expired_count?: number;
  active_invite_links_count: number;
  invitations?: Array<{
    ref: string;
    method: "email" | "employee_id" | "link";
    status: "pending" | "redeemed" | "revoked" | "expired";
    max_uses: number;
    uses_count: number;
    expires_at: string;
    created_coarse: string;
  }>;
  privacy_tradeoff_note: string;
}

export async function fetchOrgInvitationSummary() {
  const res = await orgAxios.get<OrgInvitationSummaryResponse>(
    "/organizations/me/invitations/summary",
    { headers: authHeader() },
  );
  return res.data;
}

export async function resendSingleOrgInvitation(inviteRef: string) {
  const res = await orgAxios.post(
    `/organizations/me/invitations/${encodeURIComponent(inviteRef)}/resend`,
    {},
    { headers: authHeader() },
  );
  return res.data as { message: string };
}

export async function revokeSingleOrgInvitation(inviteRef: string) {
  const res = await orgAxios.post(
    `/organizations/me/invitations/${encodeURIComponent(inviteRef)}/revoke`,
    {},
    { headers: authHeader() },
  );
  return res.data as { message: string };
}

export async function sendOrgEmailInvitations(
  emails: string[],
  expiry_days?: number,
) {
  const res = await orgAxios.post(
    "/organizations/me/invitations/email",
    { emails, expiry_days },
    { headers: authHeader() },
  );
  return res.data as {
    message: string;
    created_count: number;
    emailed_count: number;
    expires_at: string;
  };
}

export async function uploadOrgEmployeeIds(
  employee_ids: string[],
  expiry_days?: number,
) {
  const res = await orgAxios.post(
    "/organizations/me/invitations/employee-ids",
    { employee_ids, expiry_days },
    { headers: authHeader() },
  );
  return res.data as {
    message: string;
    created_count: number;
    org_code: string;
    expires_at: string;
  };
}

export async function generateOrgInviteLink(
  max_uses: number,
  expiry_days?: number,
) {
  const res = await orgAxios.post(
    "/organizations/me/invitations/link",
    { max_uses, expiry_days },
    { headers: authHeader() },
  );
  return res.data as {
    message: string;
    invite_code: string;
    invite_url: string;
    max_uses: number;
    expires_at: string;
  };
}

export async function resendOrgPendingInvitations() {
  const res = await orgAxios.post(
    "/organizations/me/invitations/resend",
    {},
    { headers: authHeader() },
  );
  return res.data as { message: string };
}

export async function revokeAllOrgInvitations() {
  const res = await orgAxios.post(
    "/organizations/me/invitations/revoke-all",
    {},
    { headers: authHeader() },
  );
  return res.data as { message: string; revoked_count: number };
}

export async function resetAllOrgAccess() {
  const res = await orgAxios.post(
    "/organizations/me/reset-access",
    {},
    { headers: authHeader() },
  );
  return res.data as { message: string; access_epoch: number };
}

export async function fetchOrgStatistics(): Promise<OrgStatisticsResponse> {
  const res = await orgAxios.get<OrgStatisticsResponse>(
    "/organizations/me/statistics",
    { headers: authHeader() },
  );
  return res.data;
}

export async function downloadOrgStatisticsCsv(): Promise<Blob> {
  const res = await orgAxios.get("/organizations/me/statistics/export.csv", {
    headers: authHeader(),
    responseType: "blob",
  });
  return res.data as Blob;
}

// ============================================================================
// EMPLOYEE INVITE REDEMPTION & ENTITLEMENTS
// ============================================================================

export async function validateOrgInvite(input: {
  inviteToken?: string;
  orgCode?: string;
  employeeId?: string;
}) {
  const res = await orgAxios.post<{
    valid: boolean;
    organization_name: string;
    plan_name: string;
    privacy_notice: string;
    device_warning: string;
  }>("/org-invites/validate", input);
  return res.data;
}

export async function registerAnonymousViaInvite(payload: {
  inviteToken?: string;
  orgCode?: string;
  employeeId?: string;
  password: string;
  language: Language;
}): Promise<RegisterAnonymousResponse> {
  const res = await orgAxios.post<RegisterAnonymousResponse>(
    "/org-invites/register/anonymous",
    payload,
  );
  return res.data;
}

export async function registerConfidentialViaInvite(
  payload: RegisterConfidentialPayload & {
    inviteToken?: string;
    orgCode?: string;
    employeeId?: string;
  },
): Promise<RegisterConfidentialResponse & { profile: ConfidentialProfileData }> {
  const res = await orgAxios.post(
    "/org-invites/register/confidential",
    payload,
  );
  return res.data;
}

export async function joinOrganizationExistingAccount(input: {
  inviteToken?: string;
  orgCode?: string;
  employeeId?: string;
}) {
  const res = await orgAxios.post<{
    message: string;
    entitlements: SurvivorEntitlementsResponse;
  }>("/org-invites/join", input, { headers: authHeader() });
  return res.data;
}

export async function fetchMySurvivorEntitlements(): Promise<SurvivorEntitlementsResponse> {
  const res = await orgAxios.get<SurvivorEntitlementsResponse>(
    "/org-invites/my-entitlements",
    { headers: authHeader() },
  );
  return res.data;
}

export async function recordSurvivorOrgEvent(payload: {
  event_type: "awareness_view" | "training_view" | "training_complete";
  content_id: string;
  topic?: string;
}): Promise<void> {
  try {
    const token = getAuthToken();
    if (!token) return;
    await orgAxios.post("/org-invites/events", payload, {
      headers: authHeader(token),
    });
  } catch {
    // Non-blocking anonymous event telemetry
  }
}

// ============================================================================
// ADMIN: ORGANIZATIONS, PLANS & PAYMENTS
// ============================================================================

export interface AdminOrganizationSummary extends OrganizationProfile {
  suspension_reason: string | null;
  invitations_summary?: {
    total: number;
    pending: number;
    redeemed: number;
    revoked: number;
    expired: number;
  };
  subscription: {
    subscription_id: string;
    plan_code: string;
    plan_name: string;
    pricing_model?: "fixed" | "per_employee";
    computed_amount?: number | null;
    currency?: string;
    billing_period?: "monthly" | "quarterly" | "annual";
    status: string;
    seats_purchased: number;
    seats_used?: number;
    current_period_start: string | null;
    current_period_end: string | null;
  } | null;
}

export interface AdminOrgPaymentItem extends OrganizationPaymentItem {
  org_id: string;
  organization_name: string;
  subscription_id: string;
  has_proof: boolean;
  proof_mime_type: string | null;
  notes: string | null;
  reviewed_by_admin_id: string | null;
}

export async function adminFetchOrganizations() {
  const res = await orgAxios.get<{ organizations: AdminOrganizationSummary[] }>(
    "/admin/organizations",
    { headers: authHeader() },
  );
  return res.data.organizations;
}

export async function adminApproveOrg(orgId: string, note?: string) {
  const res = await orgAxios.post(
    `/admin/organizations/${encodeURIComponent(orgId)}/approve`,
    { note },
    { headers: authHeader() },
  );
  return res.data as { message: string; approval_status: OrganizationApprovalStatus };
}

export async function adminRejectOrg(orgId: string, reason: string) {
  const res = await orgAxios.post(
    `/admin/organizations/${encodeURIComponent(orgId)}/reject`,
    { reason },
    { headers: authHeader() },
  );
  return res.data as { message: string; approval_status: OrganizationApprovalStatus };
}

export async function adminRequestOrgInfo(orgId: string, message: string) {
  const res = await orgAxios.post(
    `/admin/organizations/${encodeURIComponent(orgId)}/request-info`,
    { message },
    { headers: authHeader() },
  );
  return res.data as { message: string; approval_status: OrganizationApprovalStatus };
}

export async function adminSuspendOrg(orgId: string, reason?: string) {
  const res = await orgAxios.post(
    `/admin/organizations/${encodeURIComponent(orgId)}/suspend`,
    { reason },
    { headers: authHeader() },
  );
  return res.data as { message: string };
}

export async function adminReactivateOrg(orgId: string) {
  const res = await orgAxios.post(
    `/admin/organizations/${encodeURIComponent(orgId)}/reactivate`,
    {},
    { headers: authHeader() },
  );
  return res.data as { message: string };
}

export async function adminFetchAllPlans() {
  const res = await orgAxios.get<{ plans: PlanItem[] }>(
    "/admin/organizations/plans",
    { headers: authHeader() },
  );
  return res.data.plans;
}

export async function adminCreatePlanItem(payload: {
  code: string;
  name: string;
  description?: string;
  pricing_model: "fixed" | "per_employee";
  price_amount: number | null;
  currency?: string;
  billing_period: "monthly" | "quarterly" | "annual";
  duration_days?: number | null;
  seat_limit: number;
  entitlements: PlanEntitlement[];
  active?: boolean;
}) {
  const res = await orgAxios.post<{ message: string; plan: PlanItem }>(
    "/admin/organizations/plans",
    payload,
    { headers: authHeader() },
  );
  return res.data;
}

export async function adminUpdatePlanItem(
  code: string,
  updates: Partial<PlanItem>,
) {
  const res = await orgAxios.put<{ message: string; plan: PlanItem }>(
    `/admin/organizations/plans/${encodeURIComponent(code)}`,
    updates,
    { headers: authHeader() },
  );
  return res.data;
}

export async function adminFetchOrgInvoices() {
  const res = await orgAxios.get<{ invoices: OrganizationInvoiceItem[] }>(
    "/admin/organizations/invoices",
    { headers: authHeader() },
  );
  return res.data.invoices;
}

export async function adminFetchOrgPayments(status?: string) {
  const res = await orgAxios.get<{ payments: AdminOrgPaymentItem[] }>(
    "/admin/organizations/payments",
    {
      headers: authHeader(),
      params: status ? { status } : undefined,
    },
  );
  return res.data.payments;
}

export async function adminFetchPaymentProofSignedUrl(paymentId: string) {
  const res = await orgAxios.get<{
    url: string;
    expires_at: string;
    expires_in_seconds: number;
  }>(`/admin/organizations/payments/${encodeURIComponent(paymentId)}/proof-url`, {
    headers: authHeader(),
  });
  return `${API_BASE_URL}${res.data.url}`;
}

export async function adminApproveOrgPayment(paymentId: string) {
  const res = await orgAxios.post(
    `/admin/organizations/payments/${encodeURIComponent(paymentId)}/approve`,
    {},
    { headers: authHeader() },
  );
  return res.data as { message: string };
}

export async function adminRejectOrgPayment(paymentId: string, reason: string) {
  const res = await orgAxios.post(
    `/admin/organizations/payments/${encodeURIComponent(paymentId)}/reject`,
    { reason },
    { headers: authHeader() },
  );
  return res.data as { message: string };
}

export async function adminTriggerOrgAggregateJob() {
  const res = await orgAxios.post(
    "/admin/organizations/run-aggregate-job",
    {},
    { headers: authHeader() },
  );
  return res.data as {
    message: string;
    result: {
      cadence: string;
      period_label: string;
      organizations_processed: number;
      expired_invites_cleaned: number;
    };
  };
}
