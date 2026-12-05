import axios from "axios";
import { API_BASE_URL, API_ROOT } from "./apiConfig";
import { getAuthToken } from "../services/auth";

export type AdPlacement =
  | "public_video_feed"
  | "awareness_section"
  | "public_landing"
  | "justice_portal";

export type AdStatus =
  | "pending_approval"
  | "approved"
  | "active"
  | "paused"
  | "rejected"
  | "expired";

export type AdPaymentStatus = "pending" | "confirmed" | "demo_confirmed";

export interface PublicAdItem {
  ad_id: string;
  title: string;
  description: string;
  advertiser_name: string;
  advertiser_company: string;
  campaign_name: string;
  media_type: "image" | "video";
  media_url: string | null;
  destination_url: string;
  placement: AdPlacement;
  sponsored_label: string;
}

export interface AdminAdItem {
  ad_id: string;
  title: string;
  description: string;
  advertiser_name: string;
  advertiser_company: string;
  advertiser_email: string;
  advertiser_phone: string | null;
  campaign_name: string;
  media_type: "image" | "video";
  media_url: string | null;
  has_uploaded_media: boolean;
  destination_url: string;
  placement: AdPlacement;
  status: AdStatus;
  start_date: string;
  end_date: string;
  agreed_payment: number;
  currency: string;
  payment_status: AdPaymentStatus;
  is_demo_payment: boolean;
  impressions: number;
  clicks: number;
  ctr_percent: number;
  rejection_reason: string | null;
  created_at: string;
}

export interface AdAnalyticsSummary {
  summary: {
    total_campaigns: number;
    active_campaigns: number;
    pending_approval: number;
    paused_campaigns: number;
    total_impressions: number;
    total_clicks: number;
    overall_ctr_percent: number;
  };
  by_placement: Record<
    string,
    { campaigns: number; impressions: number; clicks: number }
  >;
  daily: Array<{
    ad_id: string;
    placement: string;
    date_bucket: string;
    impressions: number;
    clicks: number;
  }>;
}

export interface AdminRevenueReport {
  currency: string;
  summary: {
    confirmed_organization_revenue: number;
    demo_organization_revenue: number;
    pending_organization_revenue: number;
    confirmed_ad_revenue: number;
    demo_ad_revenue: number;
    pending_ad_revenue: number;
    total_confirmed_revenue: number;
    total_demo_revenue: number;
  };
  organization_transactions: Array<{
    payment_id: string;
    org_id: string;
    organization_name: string;
    plan_code: string;
    provider: string;
    is_demo: boolean;
    amount: number | null;
    amount_display: string;
    currency: string;
    status: string;
    transaction_reference: string;
    created_at: string;
    reviewed_at: string | null;
  }>;
  invoices: Array<{
    invoice_id: string;
    org_id: string;
    organization_name: string;
    plan_name: string;
    amount_display: string;
    status: string;
    is_demo: boolean;
    issued_at: string;
    paid_at: string | null;
  }>;
  ad_campaigns: AdminAdItem[];
}

const adAxios = axios.create({
  baseURL: API_ROOT,
  withCredentials: true,
});

function authHeader() {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function resolveAdMediaSrc(url: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${API_BASE_URL}${url}`;
}

export async function fetchPublicAds(
  placement: AdPlacement,
): Promise<PublicAdItem[]> {
  const res = await adAxios.get<{ ads: PublicAdItem[] }>("/ads/public", {
    params: { placement },
  });
  return res.data.ads || [];
}

export async function trackAdImpression(adId: string): Promise<void> {
  try {
    await adAxios.post(`/ads/${encodeURIComponent(adId)}/impression`);
  } catch {
    // Non-blocking
  }
}

export async function trackAdClick(adId: string): Promise<void> {
  try {
    await adAxios.post(`/ads/${encodeURIComponent(adId)}/click`);
  } catch {
    // Non-blocking
  }
}

export async function adminFetchAds(status?: string): Promise<AdminAdItem[]> {
  const res = await adAxios.get<{ ads: AdminAdItem[] }>("/admin/ads", {
    headers: authHeader(),
    params: status ? { status } : undefined,
  });
  return res.data.ads || [];
}

export async function adminCreateAd(formData: FormData): Promise<AdminAdItem> {
  const res = await adAxios.post<{ ad: AdminAdItem }>("/admin/ads", formData, {
    headers: authHeader(),
  });
  return res.data.ad;
}

export async function adminApproveAd(adId: string): Promise<AdminAdItem> {
  const res = await adAxios.post<{ ad: AdminAdItem }>(
    `/admin/ads/${encodeURIComponent(adId)}/approve`,
    {},
    { headers: authHeader() },
  );
  return res.data.ad;
}

export async function adminRejectAd(
  adId: string,
  reason: string,
): Promise<AdminAdItem> {
  const res = await adAxios.post<{ ad: AdminAdItem }>(
    `/admin/ads/${encodeURIComponent(adId)}/reject`,
    { reason },
    { headers: authHeader() },
  );
  return res.data.ad;
}

export async function adminPauseAd(adId: string): Promise<AdminAdItem> {
  const res = await adAxios.post<{ ad: AdminAdItem }>(
    `/admin/ads/${encodeURIComponent(adId)}/pause`,
    {},
    { headers: authHeader() },
  );
  return res.data.ad;
}

export async function adminResumeAd(adId: string): Promise<AdminAdItem> {
  const res = await adAxios.post<{ ad: AdminAdItem }>(
    `/admin/ads/${encodeURIComponent(adId)}/resume`,
    {},
    { headers: authHeader() },
  );
  return res.data.ad;
}

export async function adminDeleteAd(adId: string): Promise<void> {
  await adAxios.delete(`/admin/ads/${encodeURIComponent(adId)}`, {
    headers: authHeader(),
  });
}

export async function adminFetchAdAnalytics(): Promise<AdAnalyticsSummary> {
  const res = await adAxios.get<AdAnalyticsSummary>("/admin/ads/analytics", {
    headers: authHeader(),
  });
  return res.data;
}

export async function adminFetchRevenueReport(): Promise<AdminRevenueReport> {
  const res = await adAxios.get<AdminRevenueReport>("/admin/ads/revenue", {
    headers: authHeader(),
  });
  return res.data;
}
