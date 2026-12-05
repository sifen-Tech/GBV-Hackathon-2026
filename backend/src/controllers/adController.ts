import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import type { Request, Response } from "express";
import type { AdminRequest } from "../middleware/adminAuthMiddleware";
import {
  AD_PLACEMENTS,
  Advertisement,
  type AdMediaType,
  type AdPaymentStatus,
  type AdPlacement,
  type AdStatus,
} from "../models/Advertisement";
import { AdvertisementAnalytics } from "../models/AdvertisementAnalytics";
import { Invoice } from "../models/Invoice";
import { Payment } from "../models/Payment";
import { Organization } from "../models/Organization";
import { writeAudit } from "../modules/civic/audit";
import { createWithUniqueId } from "../utils/idGenerator";

const AD_MEDIA_DIR = path.resolve(
  process.env.AD_MEDIA_STORAGE_DIR || path.join(process.cwd(), "storage", "ads"),
);

const ALLOWED_AD_MIMES: Record<string, { ext: string; mediaType: AdMediaType }> = {
  "image/jpeg": { ext: ".jpg", mediaType: "image" },
  "image/png": { ext: ".png", mediaType: "image" },
  "image/webp": { ext: ".webp", mediaType: "image" },
  "image/gif": { ext: ".gif", mediaType: "image" },
  "video/mp4": { ext: ".mp4", mediaType: "video" },
  "video/webm": { ext: ".webm", mediaType: "video" },
};

const SAFE_MEDIA_FILENAME =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|png|webp|gif|mp4|webm)$/i;

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function getDateBucket(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function resolvePublicMediaUrl(ad: any): string | null {
  if (ad.media_file_name) {
    return `/api/ads/${encodeURIComponent(ad.ad_id)}/media`;
  }
  return ad.media_url || null;
}

function sanitizeAdForAdmin(ad: any) {
  const impressions = Number(ad.impressions ?? 0);
  const clicks = Number(ad.clicks ?? 0);
  const ctr =
    impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0;

  return {
    ad_id: ad.ad_id,
    title: ad.title,
    description: ad.description,
    advertiser_name: ad.advertiser_name,
    advertiser_company: ad.advertiser_company,
    advertiser_email: ad.advertiser_email,
    advertiser_phone: ad.advertiser_phone,
    campaign_name: ad.campaign_name,
    media_type: ad.media_type,
    media_url: resolvePublicMediaUrl(ad),
    has_uploaded_media: Boolean(ad.media_file_name),
    destination_url: ad.destination_url,
    placement: ad.placement,
    status: ad.status,
    start_date: ad.start_date,
    end_date: ad.end_date,
    agreed_payment: ad.agreed_payment,
    currency: ad.currency,
    payment_status: ad.payment_status,
    is_demo_payment: Boolean(ad.is_demo_payment),
    impressions,
    clicks,
    ctr_percent: ctr,
    reviewed_by_admin_id: ad.reviewed_by_admin_id,
    reviewed_at: ad.reviewed_at,
    rejection_reason: ad.rejection_reason,
    created_at: ad.created_at,
    updated_at: ad.updated_at,
  };
}

function sanitizeAdForPublic(ad: any) {
  return {
    ad_id: ad.ad_id,
    title: ad.title,
    description: ad.description,
    advertiser_name: ad.advertiser_name,
    advertiser_company: ad.advertiser_company,
    campaign_name: ad.campaign_name,
    media_type: ad.media_type,
    media_url: resolvePublicMediaUrl(ad),
    destination_url: ad.destination_url,
    placement: ad.placement,
    sponsored_label: "Sponsored Advertisement",
  };
}

async function expireElapsedAds(): Promise<void> {
  await Advertisement.updateMany(
    {
      status: { $in: ["active", "approved", "paused"] },
      end_date: { $lt: new Date() },
    },
    { $set: { status: "expired" } },
  ).catch(() => {});
}

// ============================================================================
// PUBLIC PLACEMENT ENDPOINTS (NO SURVIVOR TARGETING, PUBLIC PAGES ONLY)
// ============================================================================

export async function listPublicAdsByPlacement(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const placement = String(req.query.placement || "").trim();
    if (!(AD_PLACEMENTS as readonly string[]).includes(placement)) {
      res.status(400).json({
        message: "Invalid or non-public advertisement placement.",
      });
      return;
    }

    await expireElapsedAds();
    const now = new Date();
    const ads = await Advertisement.find({
      placement: placement as AdPlacement,
      status: "active",
      start_date: { $lte: now },
      end_date: { $gte: now },
    })
      .sort({ created_at: -1 })
      .limit(5)
      .lean();

    res.status(200).json({
      success: true,
      ads: ads.map(sanitizeAdForPublic),
    });
  } catch (error) {
    console.error("List public ads error:", error);
    res.status(500).json({ message: "Failed to load sponsored content." });
  }
}

export async function streamAdMedia(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const adId = String(req.params.adId || "").trim();
    const ad = await Advertisement.findOne({ ad_id: adId }).lean();
    if (!ad || !ad.media_file_name || !SAFE_MEDIA_FILENAME.test(ad.media_file_name)) {
      res.status(404).json({ message: "Advertisement media not found." });
      return;
    }

    const filePath = path.join(AD_MEDIA_DIR, ad.media_file_name);
    res.setHeader("Content-Type", ad.media_mime_type || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(404).json({ message: "Media file not found." });
      }
    });
  } catch {
    if (!res.headersSent) {
      res.status(500).json({ message: "Failed to load advertisement media." });
    }
  }
}

export async function recordAdImpression(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const adId = String(req.params.adId || "").trim();
    const now = new Date();
    const ad = await Advertisement.findOneAndUpdate(
      {
        ad_id: adId,
        status: "active",
        start_date: { $lte: now },
        end_date: { $gte: now },
      },
      { $inc: { impressions: 1 } },
      { new: true },
    );

    if (!ad) {
      res.status(404).json({ message: "Active advertisement not found." });
      return;
    }

    await AdvertisementAnalytics.findOneAndUpdate(
      { ad_id: adId, date_bucket: getDateBucket(now) },
      {
        $setOnInsert: { ad_id: adId, placement: ad.placement, date_bucket: getDateBucket(now) },
        $inc: { impressions: 1 },
      },
      { upsert: true },
    ).catch(() => {});

    res.status(200).json({ success: true, impressions: ad.impressions });
  } catch {
    res.status(500).json({ message: "Failed to record impression." });
  }
}

export async function recordAdClick(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const adId = String(req.params.adId || "").trim();
    const now = new Date();
    const ad = await Advertisement.findOneAndUpdate(
      {
        ad_id: adId,
        status: "active",
        start_date: { $lte: now },
        end_date: { $gte: now },
      },
      { $inc: { clicks: 1 } },
      { new: true },
    );

    if (!ad) {
      res.status(404).json({ message: "Active advertisement not found." });
      return;
    }

    await AdvertisementAnalytics.findOneAndUpdate(
      { ad_id: adId, date_bucket: getDateBucket(now) },
      {
        $setOnInsert: { ad_id: adId, placement: ad.placement, date_bucket: getDateBucket(now) },
        $inc: { clicks: 1 },
      },
      { upsert: true },
    ).catch(() => {});

    res.status(200).json({
      success: true,
      clicks: ad.clicks,
      destination_url: ad.destination_url,
    });
  } catch {
    res.status(500).json({ message: "Failed to record click." });
  }
}

// ============================================================================
// ADMIN: ADVERTISEMENT MANAGEMENT, CAMPAIGN ANALYTICS & REVENUE REPORTS
// ============================================================================

export async function adminListAds(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    await expireElapsedAds();
    const statusFilter =
      typeof req.query.status === "string" ? req.query.status.trim() : "";
    const query: Record<string, unknown> = {};
    if (statusFilter) query.status = statusFilter;

    const ads = await Advertisement.find(query).sort({ created_at: -1 }).lean();
    res.status(200).json({
      success: true,
      ads: ads.map(sanitizeAdForAdmin),
    });
  } catch (error) {
    console.error("Admin list ads error:", error);
    res.status(500).json({ message: "Failed to load advertisements." });
  }
}

export async function adminCreateAd(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  let savedFileName: string | null = null;
  try {
    const adminId = req.auth?.id || "admin";
    const body = req.body ?? {};
    const {
      title,
      description,
      advertiser_name,
      advertiser_company = "",
      advertiser_email,
      advertiser_phone = null,
      campaign_name,
      media_type = "image",
      media_url = null,
      destination_url,
      placement,
      start_date,
      end_date,
      agreed_payment = 0,
      currency = "ETB",
      payment_status = "pending",
      is_demo_payment = false,
      initial_status = "pending_approval",
    } = body;

    if (
      typeof title !== "string" ||
      !title.trim() ||
      typeof description !== "string" ||
      !description.trim() ||
      typeof advertiser_name !== "string" ||
      !advertiser_name.trim() ||
      typeof advertiser_email !== "string" ||
      !advertiser_email.trim() ||
      typeof campaign_name !== "string" ||
      !campaign_name.trim()
    ) {
      res.status(400).json({
        message: "Title, description, campaign name, advertiser name, and advertiser email are required.",
      });
      return;
    }

    if (
      typeof destination_url !== "string" ||
      !isValidHttpUrl(destination_url.trim())
    ) {
      res.status(400).json({
        message: "A valid http(s) destination URL is required.",
      });
      return;
    }

    if (!(AD_PLACEMENTS as readonly string[]).includes(String(placement))) {
      res.status(400).json({
        message: "Please choose a valid public placement.",
      });
      return;
    }

    const startDate = new Date(start_date);
    const endDate = new Date(end_date);
    if (
      Number.isNaN(startDate.getTime()) ||
      Number.isNaN(endDate.getTime()) ||
      endDate <= startDate
    ) {
      res.status(400).json({
        message: "Campaign end date must be after start date.",
      });
      return;
    }

    const numericPayment = Number(agreed_payment);
    if (!Number.isFinite(numericPayment) || numericPayment < 0) {
      res.status(400).json({ message: "Agreed payment must be a non-negative number." });
      return;
    }

    const file = (req as Request & {
      file?: { buffer: Buffer; mimetype: string; originalname: string };
    }).file;

    let resolvedMediaType: AdMediaType =
      media_type === "video" ? "video" : "image";
    let resolvedMediaMime: string | null = null;
    let resolvedMediaUrl: string | null =
      typeof media_url === "string" && media_url.trim()
        ? media_url.trim()
        : null;

    if (resolvedMediaUrl && !isValidHttpUrl(resolvedMediaUrl)) {
      res.status(400).json({ message: "Media URL must be a valid http(s) URL." });
      return;
    }

    if (file) {
      const mimeMeta = ALLOWED_AD_MIMES[file.mimetype];
      if (!mimeMeta) {
        res.status(400).json({
          message: "Unsupported media file. Upload JPG, PNG, WebP, GIF, MP4, or WebM.",
        });
        return;
      }
      await mkdir(AD_MEDIA_DIR, { recursive: true });
      savedFileName = `${randomUUID()}${mimeMeta.ext}`;
      await writeFile(path.join(AD_MEDIA_DIR, savedFileName), file.buffer);
      resolvedMediaType = mimeMeta.mediaType;
      resolvedMediaMime = file.mimetype;
      resolvedMediaUrl = null;
    }

    const resolvedPaymentStatus: AdPaymentStatus =
      payment_status === "confirmed" || payment_status === "demo_confirmed"
        ? payment_status
        : "pending";
    const isDemo =
      is_demo_payment === true ||
      is_demo_payment === "true" ||
      resolvedPaymentStatus === "demo_confirmed";

    const status: AdStatus =
      initial_status === "active"
        ? "active"
        : initial_status === "approved"
          ? "approved"
          : "pending_approval";

    const ad = await createWithUniqueId(
      "AD",
      async (adId) =>
        Advertisement.create({
          ad_id: adId,
          title: title.trim().slice(0, 140),
          description: description.trim().slice(0, 600),
          advertiser_name: advertiser_name.trim().slice(0, 140),
          advertiser_company:
            typeof advertiser_company === "string"
              ? advertiser_company.trim().slice(0, 160)
              : "",
          advertiser_email: advertiser_email.trim().toLowerCase().slice(0, 180),
          advertiser_phone:
            typeof advertiser_phone === "string" && advertiser_phone.trim()
              ? advertiser_phone.trim().slice(0, 50)
              : null,
          campaign_name: campaign_name.trim().slice(0, 160),
          media_type: resolvedMediaType,
          media_file_name: savedFileName,
          media_mime_type: resolvedMediaMime,
          media_url: resolvedMediaUrl,
          destination_url: destination_url.trim(),
          placement: placement as AdPlacement,
          status,
          start_date: startDate,
          end_date: endDate,
          agreed_payment: numericPayment,
          currency:
            typeof currency === "string" && currency.trim()
              ? currency.trim().toUpperCase().slice(0, 10)
              : "ETB",
          payment_status: resolvedPaymentStatus,
          is_demo_payment: isDemo,
          reviewed_by_admin_id: status === "pending_approval" ? null : adminId,
          reviewed_at: status === "pending_approval" ? null : new Date(),
          created_by_admin_id: adminId,
        }),
      "ad_id",
    );
    savedFileName = null;

    await writeAudit({
      actorId: adminId,
      action: "ad.created",
      targetType: "advertisement",
      targetId: ad.ad_id,
    });

    res.status(201).json({
      success: true,
      message: "Advertisement created successfully.",
      ad: sanitizeAdForAdmin(ad),
    });
  } catch (error) {
    if (savedFileName) {
      await unlink(path.join(AD_MEDIA_DIR, savedFileName)).catch(() => {});
    }
    console.error("Admin create ad error:", error);
    res.status(500).json({ message: "Failed to create advertisement." });
  }
}

export async function adminApproveAd(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const adId = String(req.params.adId || "").trim();
    const ad = await Advertisement.findOne({ ad_id: adId });
    if (!ad) {
      res.status(404).json({ message: "Advertisement not found." });
      return;
    }

    const now = new Date();
    if (ad.end_date < now) {
      ad.status = "expired";
    } else if (ad.start_date <= now) {
      ad.status = "active";
    } else {
      ad.status = "approved";
    }
    ad.reviewed_by_admin_id = adminId;
    ad.reviewed_at = now;
    ad.rejection_reason = null;
    await ad.save();

    await writeAudit({
      actorId: adminId,
      action: "ad.approved",
      targetType: "advertisement",
      targetId: ad.ad_id,
    });

    res.status(200).json({
      success: true,
      message: `Advertisement ${ad.status === "active" ? "approved and activated" : "approved"}.`,
      ad: sanitizeAdForAdmin(ad),
    });
  } catch (error) {
    console.error("Admin approve ad error:", error);
    res.status(500).json({ message: "Failed to approve advertisement." });
  }
}

export async function adminRejectAd(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const adId = String(req.params.adId || "").trim();
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 300)
        : "Advertisement rejected by SafePath administrator.";

    const ad = await Advertisement.findOne({ ad_id: adId });
    if (!ad) {
      res.status(404).json({ message: "Advertisement not found." });
      return;
    }

    ad.status = "rejected";
    ad.reviewed_by_admin_id = adminId;
    ad.reviewed_at = new Date();
    ad.rejection_reason = reason;
    await ad.save();

    await writeAudit({
      actorId: adminId,
      action: "ad.rejected",
      targetType: "advertisement",
      targetId: ad.ad_id,
    });

    res.status(200).json({
      success: true,
      message: "Advertisement rejected.",
      ad: sanitizeAdForAdmin(ad),
    });
  } catch (error) {
    console.error("Admin reject ad error:", error);
    res.status(500).json({ message: "Failed to reject advertisement." });
  }
}

export async function adminPauseAd(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const adId = String(req.params.adId || "").trim();
    const ad = await Advertisement.findOne({ ad_id: adId });
    if (!ad) {
      res.status(404).json({ message: "Advertisement not found." });
      return;
    }

    ad.status = "paused";
    await ad.save();

    await writeAudit({
      actorId: adminId,
      action: "ad.paused",
      targetType: "advertisement",
      targetId: ad.ad_id,
    });

    res.status(200).json({
      success: true,
      message: "Campaign paused.",
      ad: sanitizeAdForAdmin(ad),
    });
  } catch {
    res.status(500).json({ message: "Failed to pause advertisement." });
  }
}

export async function adminResumeAd(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const adId = String(req.params.adId || "").trim();
    const ad = await Advertisement.findOne({ ad_id: adId });
    if (!ad) {
      res.status(404).json({ message: "Advertisement not found." });
      return;
    }

    const now = new Date();
    if (ad.end_date < now) {
      ad.status = "expired";
    } else {
      ad.status = ad.start_date <= now ? "active" : "approved";
    }
    await ad.save();

    await writeAudit({
      actorId: adminId,
      action: "ad.resumed",
      targetType: "advertisement",
      targetId: ad.ad_id,
    });

    res.status(200).json({
      success: true,
      message: "Campaign resumed.",
      ad: sanitizeAdForAdmin(ad),
    });
  } catch {
    res.status(500).json({ message: "Failed to resume advertisement." });
  }
}

export async function adminDeleteAd(
  req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const adminId = req.auth?.id || "admin";
    const adId = String(req.params.adId || "").trim();
    const ad = await Advertisement.findOne({ ad_id: adId });
    if (!ad) {
      res.status(404).json({ message: "Advertisement not found." });
      return;
    }

    if (ad.media_file_name && SAFE_MEDIA_FILENAME.test(ad.media_file_name)) {
      await unlink(path.join(AD_MEDIA_DIR, ad.media_file_name)).catch(() => {});
    }

    await Advertisement.deleteOne({ ad_id: adId });
    await AdvertisementAnalytics.deleteMany({ ad_id: adId }).catch(() => {});

    await writeAudit({
      actorId: adminId,
      action: "ad.deleted",
      targetType: "advertisement",
      targetId: adId,
    });

    res.status(200).json({
      success: true,
      message: "Advertisement removed.",
    });
  } catch {
    res.status(500).json({ message: "Failed to delete advertisement." });
  }
}

export async function adminGetAdAnalytics(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    await expireElapsedAds();
    const [ads, daily] = await Promise.all([
      Advertisement.find().lean(),
      AdvertisementAnalytics.find().sort({ date_bucket: -1 }).limit(90).lean(),
    ]);

    const totalImpressions = ads.reduce((s, a) => s + (a.impressions ?? 0), 0);
    const totalClicks = ads.reduce((s, a) => s + (a.clicks ?? 0), 0);
    const overallCtr =
      totalImpressions > 0
        ? Math.round((totalClicks / totalImpressions) * 10000) / 100
        : 0;

    const byPlacement: Record<
      string,
      { campaigns: number; impressions: number; clicks: number }
    > = {};
    for (const ad of ads) {
      const b = byPlacement[ad.placement] || {
        campaigns: 0,
        impressions: 0,
        clicks: 0,
      };
      b.campaigns += 1;
      b.impressions += ad.impressions ?? 0;
      b.clicks += ad.clicks ?? 0;
      byPlacement[ad.placement] = b;
    }

    res.status(200).json({
      success: true,
      summary: {
        total_campaigns: ads.length,
        active_campaigns: ads.filter((a) => a.status === "active").length,
        pending_approval: ads.filter((a) => a.status === "pending_approval").length,
        paused_campaigns: ads.filter((a) => a.status === "paused").length,
        total_impressions: totalImpressions,
        total_clicks: totalClicks,
        overall_ctr_percent: overallCtr,
      },
      by_placement: byPlacement,
      daily,
    });
  } catch (error) {
    console.error("Admin ad analytics error:", error);
    res.status(500).json({ message: "Failed to load advertisement analytics." });
  }
}

export async function adminGetRevenueReport(
  _req: AdminRequest,
  res: Response,
): Promise<void> {
  try {
    const [payments, invoices, ads, orgs] = await Promise.all([
      Payment.find().sort({ created_at: -1 }).lean(),
      Invoice.find().sort({ issued_at: -1 }).lean().catch(() => []),
      Advertisement.find().sort({ created_at: -1 }).lean(),
      Organization.find().select("org_id name").lean(),
    ]);

    const orgNames = new Map<string, string>();
    for (const o of orgs) orgNames.set(o.org_id, o.name);

    const orgConfirmedRevenue = payments
      .filter((p) => p.status === "approved" && p.provider !== "gateway_stub")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const orgDemoConfirmedRevenue = payments
      .filter((p) => p.status === "approved" && p.provider === "gateway_stub")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const orgPendingRevenue = payments
      .filter((p) => p.status === "pending_review" || p.status === "webhook_pending")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const adConfirmedRevenue = ads
      .filter((a) => a.payment_status === "confirmed" && !a.is_demo_payment)
      .reduce((sum, a) => sum + (Number(a.agreed_payment) || 0), 0);

    const adDemoRevenue = ads
      .filter((a) => a.payment_status === "demo_confirmed" || (a.payment_status === "confirmed" && a.is_demo_payment))
      .reduce((sum, a) => sum + (Number(a.agreed_payment) || 0), 0);

    const adPendingRevenue = ads
      .filter((a) => a.payment_status === "pending")
      .reduce((sum, a) => sum + (Number(a.agreed_payment) || 0), 0);

    res.status(200).json({
      success: true,
      currency: "ETB",
      summary: {
        confirmed_organization_revenue: orgConfirmedRevenue,
        demo_organization_revenue: orgDemoConfirmedRevenue,
        pending_organization_revenue: orgPendingRevenue,
        confirmed_ad_revenue: adConfirmedRevenue,
        demo_ad_revenue: adDemoRevenue,
        pending_ad_revenue: adPendingRevenue,
        total_confirmed_revenue: orgConfirmedRevenue + adConfirmedRevenue,
        total_demo_revenue: orgDemoConfirmedRevenue + adDemoRevenue,
      },
      organization_transactions: payments.map((p) => ({
        payment_id: p.payment_id,
        org_id: p.org_id,
        organization_name: orgNames.get(p.org_id) || p.org_id,
        plan_code: p.plan_code,
        provider: p.provider,
        is_demo: p.provider === "gateway_stub",
        amount: p.amount,
        amount_display: p.amount_display,
        currency: p.currency,
        status: p.status,
        transaction_reference: p.transaction_reference,
        created_at: p.created_at,
        reviewed_at: p.reviewed_at,
      })),
      invoices: (invoices || []).map((inv: any) => ({
        invoice_id: inv.invoice_id,
        org_id: inv.org_id,
        organization_name: orgNames.get(inv.org_id) || inv.org_id,
        plan_name: inv.plan_name,
        amount_display: inv.amount_display,
        status: inv.status,
        is_demo: Boolean(inv.is_demo),
        issued_at: inv.issued_at,
        paid_at: inv.paid_at,
      })),
      ad_campaigns: ads.map(sanitizeAdForAdmin),
    });
  } catch (error) {
    console.error("Admin revenue report error:", error);
    res.status(500).json({ message: "Failed to load revenue report." });
  }
}
