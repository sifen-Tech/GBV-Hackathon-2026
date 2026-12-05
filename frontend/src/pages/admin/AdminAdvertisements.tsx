import { useEffect, useState } from "react";
import {
  BarChart3,
  Check,
  ExternalLink,
  Megaphone,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import {
  adminApproveAd,
  adminCreateAd,
  adminDeleteAd,
  adminFetchAdAnalytics,
  adminFetchAds,
  adminPauseAd,
  adminRejectAd,
  adminResumeAd,
  resolveAdMediaSrc,
  type AdAnalyticsSummary,
  type AdPaymentStatus,
  type AdPlacement,
  type AdminAdItem,
} from "../../api/adApi";

const PLACEMENT_OPTIONS: Array<{ value: AdPlacement; label: string }> = [
  { value: "public_video_feed", label: "Public Video Feed (Explore)" },
  { value: "awareness_section", label: "Awareness & Educational Content" },
  { value: "public_landing", label: "Public Landing Page" },
  { value: "justice_portal", label: "Justice & Accountability Portal" },
];

export default function AdminAdvertisements() {
  const [ads, setAds] = useState<AdminAdItem[]>([]);
  const [analytics, setAnalytics] = useState<AdAnalyticsSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Create form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [advertiserName, setAdvertiserName] = useState("");
  const [advertiserCompany, setAdvertiserCompany] = useState("");
  const [advertiserEmail, setAdvertiserEmail] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaUrl, setMediaUrl] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [placement, setPlacement] = useState<AdPlacement>("awareness_section");
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  const [agreedPayment, setAgreedPayment] = useState("0");
  const [paymentStatus, setPaymentStatus] =
    useState<AdPaymentStatus>("pending");
  const [initialStatus, setInitialStatus] = useState<
    "pending_approval" | "active"
  >("pending_approval");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [list, stats] = await Promise.all([
        adminFetchAds(),
        adminFetchAdAnalytics(),
      ]);
      setAds(list);
      setAnalytics(stats);
    } catch {
      setError("Failed to load advertisements and campaign analytics.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setError("");
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("title", title.trim());
      form.append("description", description.trim());
      form.append("campaign_name", campaignName.trim());
      form.append("advertiser_name", advertiserName.trim());
      if (advertiserCompany.trim()) {
        form.append("advertiser_company", advertiserCompany.trim());
      }
      form.append("advertiser_email", advertiserEmail.trim());
      form.append("media_type", mediaType);
      if (mediaFile) {
        form.append("media", mediaFile);
      } else if (mediaUrl.trim()) {
        form.append("media_url", mediaUrl.trim());
      }
      form.append("destination_url", destinationUrl.trim());
      form.append("placement", placement);
      form.append("start_date", startDate);
      form.append("end_date", endDate);
      form.append("agreed_payment", agreedPayment || "0");
      form.append("payment_status", paymentStatus);
      form.append(
        "is_demo_payment",
        paymentStatus === "demo_confirmed" ? "true" : "false",
      );
      form.append("initial_status", initialStatus);

      await adminCreateAd(form);
      setMessage("Advertisement campaign created.");
      setTitle("");
      setDescription("");
      setCampaignName("");
      setAdvertiserName("");
      setAdvertiserCompany("");
      setAdvertiserEmail("");
      setMediaFile(null);
      setMediaUrl("");
      setDestinationUrl("");
      setAgreedPayment("0");
      await load();
    } catch {
      setError("Failed to create advertisement. Check all required fields and URLs.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAction = async (fn: () => Promise<unknown>, successMsg: string) => {
    setMessage("");
    setError("");
    try {
      await fn();
      setMessage(successMsg);
      await load();
    } catch {
      setError("Operation failed.");
    }
  };

  const handleReject = async (adId: string) => {
    const reason =
      window.prompt("Enter rejection reason:") ||
      "Does not meet SafePath public advertising guidelines.";
    await handleAction(() => adminRejectAd(adId, reason), "Advertisement rejected.");
  };

  const visibleAds = ads.filter((a) =>
    statusFilter === "all" ? true : a.status === statusFilter,
  );

  return (
    <main className="min-h-screen bg-[#FAFBF7] px-4 py-7 text-[#173B28] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-4 rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
              Public Monetization
            </p>
            <h1 className="mt-1 text-2xl font-bold">
              Advertisement Management &amp; Campaign Analytics
            </h1>
            <p className="mt-1 text-sm text-[#5B6F62]">
              Manage sponsored campaigns displayed strictly on public SafePath
              pages. Never targeted using survivor data and never shown in
              reporting or private chat interfaces.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-[#BFD5C2] bg-white px-4 py-2.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
          >
            <RefreshCw size={14} />
            Refresh
          </button>
        </header>

        {message && (
          <div className="rounded-xl bg-[#E7F1E3] px-4 py-2.5 text-xs font-medium text-[#176B3A]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Campaign Analytics Summary */}
        {analytics && (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#55705D]">
                <span>Campaigns</span>
                <Megaphone size={16} className="text-[#2F8F4E]" />
              </div>
              <p className="mt-2 text-2xl font-bold">
                {analytics.summary.total_campaigns}
              </p>
              <p className="mt-1 text-xs text-[#5B6F62]">
                Active: {analytics.summary.active_campaigns} · Pending:{" "}
                {analytics.summary.pending_approval} · Paused:{" "}
                {analytics.summary.paused_campaigns}
              </p>
            </article>
            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#55705D]">
                <span>Total Impressions</span>
                <BarChart3 size={16} className="text-[#2F8F4E]" />
              </div>
              <p className="mt-2 text-2xl font-bold">
                {analytics.summary.total_impressions.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-[#5B6F62]">Public views only</p>
            </article>
            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#55705D]">
                <span>Total Clicks</span>
                <ExternalLink size={16} className="text-[#2F8F4E]" />
              </div>
              <p className="mt-2 text-2xl font-bold">
                {analytics.summary.total_clicks.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-[#5B6F62]">
                CTR: {analytics.summary.overall_ctr_percent}%
              </p>
            </article>
            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase text-[#55705D]">
                Placement Performance
              </p>
              <div className="mt-2 space-y-1 text-xs text-[#5B6F62]">
                {Object.entries(analytics.by_placement).length === 0 ? (
                  <p>No active placements yet</p>
                ) : (
                  Object.entries(analytics.by_placement).map(([pl, stat]) => (
                    <p key={pl} className="flex justify-between gap-2">
                      <span className="truncate">{pl.replace(/_/g, " ")}</span>
                      <span className="font-mono font-semibold text-[#173B28]">
                        {stat.impressions} / {stat.clicks}
                      </span>
                    </p>
                  ))
                )}
              </div>
            </article>
          </section>
        )}

        {/* Create Advertisement */}
        <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-bold">Create Advertisement Campaign</h2>
          <form
            onSubmit={handleCreate}
            className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3"
          >
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Advertisement Title *"
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />
            <input
              type="text"
              required
              value={campaignName}
              onChange={(e) => setCampaignName(e.target.value)}
              placeholder="Campaign Name *"
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />
            <select
              value={placement}
              onChange={(e) => setPlacement(e.target.value as AdPlacement)}
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            >
              {PLACEMENT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              required
              value={advertiserName}
              onChange={(e) => setAdvertiserName(e.target.value)}
              placeholder="Advertiser Contact Name *"
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />
            <input
              type="text"
              value={advertiserCompany}
              onChange={(e) => setAdvertiserCompany(e.target.value)}
              placeholder="Advertiser Organization / Brand"
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />
            <input
              type="email"
              required
              value={advertiserEmail}
              onChange={(e) => setAdvertiserEmail(e.target.value)}
              placeholder="Advertiser Email *"
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />

            <input
              type="url"
              required
              value={destinationUrl}
              onChange={(e) => setDestinationUrl(e.target.value)}
              placeholder="Destination URL (https://...) *"
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />
            <select
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as "image" | "video")}
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            >
              <option value="image">Image Creative</option>
              <option value="video">Video Creative</option>
            </select>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 text-[11px]"
            />

            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="Or External Media URL (optional if file uploaded)"
              className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />
            <div>
              <label className="mb-1 block font-semibold">Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">End Date</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold">
                Agreed Payment (ETB)
              </label>
              <input
                type="number"
                min={0}
                value={agreedPayment}
                onChange={(e) => setAgreedPayment(e.target.value)}
                className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Payment Status</label>
              <select
                value={paymentStatus}
                onChange={(e) =>
                  setPaymentStatus(e.target.value as AdPaymentStatus)
                }
                className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
              >
                <option value="pending">Pending Payment</option>
                <option value="confirmed">Confirmed Payment</option>
                <option value="demo_confirmed">Demo Confirmed [DEMO]</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Initial Status</label>
              <select
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(
                    e.target.value as "pending_approval" | "active",
                  )
                }
                className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
              >
                <option value="pending_approval">Pending Approval</option>
                <option value="active">Active Immediately</option>
              </select>
            </div>

            <textarea
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Advertisement description *"
              className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2.5 outline-none focus:border-[#2F8F4E]"
            />

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-[#176B3A] px-5 py-2.5 font-semibold text-white hover:bg-[#2F8F4E] disabled:opacity-50"
            >
              <Plus size={14} />
              <span>{submitting ? "Creating..." : "Create Advertisement"}</span>
            </button>
          </form>
        </section>

        {/* Filter & List */}
        <div className="flex flex-wrap gap-2">
          {[
            "all",
            "pending_approval",
            "approved",
            "active",
            "paused",
            "rejected",
            "expired",
          ].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                statusFilter === s
                  ? "bg-[#176B3A] text-white"
                  : "border border-[#DCE9D8] bg-white text-[#5B6F62] hover:bg-[#E7F1E3]"
              }`}
            >
              {s.replace(/_/g, " ")}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="text-sm text-[#5B6F62]">Loading advertisements...</p>
        ) : visibleAds.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE9D8] bg-white p-8 text-center text-sm text-[#5B6F62]">
            No advertisements match this filter.
          </div>
        ) : (
          <div className="grid gap-4">
            {visibleAds.map((ad) => {
              const mediaSrc = resolveAdMediaSrc(ad.media_url);
              return (
                <article
                  key={ad.ad_id}
                  className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="flex flex-col gap-4 sm:flex-row">
                      {mediaSrc && (
                        <div className="h-24 w-36 shrink-0 overflow-hidden rounded-xl bg-[#FAFBF7]">
                          {ad.media_type === "video" ? (
                            <video
                              src={mediaSrc}
                              muted
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <img
                              src={mediaSrc}
                              alt={ad.title}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                      )}
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold">{ad.title}</h3>
                          <span className="rounded-full bg-[#FAFBF7] px-2 py-0.5 font-mono text-[11px] text-[#55705D]">
                            {ad.ad_id}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                              ad.status === "active"
                                ? "bg-[#E7F1E3] text-[#176B3A]"
                                : ad.status === "rejected" || ad.status === "expired"
                                  ? "bg-red-50 text-red-700"
                                  : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {ad.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        <p className="text-[#5B6F62]">{ad.description}</p>
                        <p className="text-[#5B6F62]">
                          Campaign: <strong>{ad.campaign_name}</strong> · Advertiser:{" "}
                          {ad.advertiser_company || ad.advertiser_name} (
                          {ad.advertiser_email})
                        </p>
                        <p className="text-[#5B6F62]">
                          Placement: <strong>{ad.placement.replace(/_/g, " ")}</strong> ·{" "}
                          {new Date(ad.start_date).toLocaleDateString()} –{" "}
                          {new Date(ad.end_date).toLocaleDateString()} · Payment:{" "}
                          <strong>
                            {ad.agreed_payment} {ad.currency}
                          </strong>{" "}
                          ({ad.payment_status}
                          {ad.is_demo_payment ? " [DEMO]" : ""})
                        </p>
                        <p className="font-mono text-[#176B3A]">
                          Impressions: {ad.impressions} · Clicks: {ad.clicks} · CTR:{" "}
                          {ad.ctr_percent}%
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {ad.status === "pending_approval" && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleAction(
                                () => adminApproveAd(ad.ad_id),
                                "Advertisement approved.",
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-[#2F8F4E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#176B3A]"
                          >
                            <Check size={13} />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReject(ad.ad_id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                          >
                            <X size={13} />
                            Reject
                          </button>
                        </>
                      )}
                      {ad.status === "active" && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAction(
                              () => adminPauseAd(ad.ad_id),
                              "Campaign paused.",
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                        >
                          <Pause size={13} />
                          Pause
                        </button>
                      )}
                      {(ad.status === "paused" || ad.status === "approved") && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleAction(
                              () => adminResumeAd(ad.ad_id),
                              "Campaign resumed.",
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-[#2F8F4E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#176B3A]"
                        >
                          <Play size={13} />
                          Resume
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void handleAction(
                            () => adminDeleteAd(ad.ad_id),
                            "Advertisement removed.",
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <Trash2 size={13} />
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
