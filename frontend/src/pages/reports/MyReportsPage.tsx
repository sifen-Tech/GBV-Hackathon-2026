import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  Bell,
  BellOff,
  FileCheck2,
  Loader2,
  Plus,
} from "lucide-react";
import {
  fetchMyReports,
  fetchSurvivorNotifications,
  markAllSurvivorNotificationsRead,
  updateSurvivorNotificationPreferences,
  type ReportSummary,
} from "../../api/reportApi";
import {
  NeedsReviewBadge,
  ReportStatusBadge,
  UrgentBadge,
} from "../../components/reports/ReportStatusBadge";

export default function MyReportsPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsMuted, setNotificationsMuted] = useState(false);
  const [updatingMute, setUpdatingMute] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchMyReports(), fetchSurvivorNotifications()])
      .then(([list, notif]) => {
        if (cancelled) return;
        setReports(list);
        setUnreadNotifications(notif.unread_count || 0);
        setNotificationsMuted(Boolean(notif.notifications_muted));
      })
      .catch(() => {
        if (!cancelled) setError(t("report.errors.loadReportsFailed"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const handleClearNotifications = async () => {
    try {
      await markAllSurvivorNotificationsRead();
      setUnreadNotifications(0);
    } catch {
      // ignore
    }
  };

  const handleToggleMuted = async () => {
    try {
      setUpdatingMute(true);
      const next = !notificationsMuted;
      const res = await updateSurvivorNotificationPreferences(next);
      setNotificationsMuted(res.notifications_muted);
    } catch {
      setError(
        t("report.notifications.preferenceError", {
          defaultValue: "Unable to update notification preference right now.",
        }),
      );
    } finally {
      setUpdatingMute(false);
    }
  };

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-7 sm:py-10">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#3D4B56]">
              {t("report.myReports.eyebrow")}
            </p>
            <h1 className="mt-2 text-2xl font-bold text-[#1E262C] sm:text-3xl">
              {t("report.myReports.title")}
            </h1>
            <p className="mt-1.5 text-sm text-[#3D4B56]">
              {t("report.myReports.subtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={updatingMute}
              onClick={() => void handleToggleMuted()}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold backdrop-blur-md transition ${
                notificationsMuted
                  ? "border-amber-300/70 bg-amber-50/80 text-amber-900 hover:bg-amber-100"
                  : "border-white/50 bg-white/35 text-[#1E262C] hover:bg-white/55"
              }`}
            >
              {notificationsMuted ? <BellOff size={15} /> : <Bell size={15} className="text-[#1E262C]" />}
              <span>
                {notificationsMuted
                  ? t("report.notifications.mutedLabel", { defaultValue: "Notifications Muted" })
                  : t("report.notifications.activeLabel", { defaultValue: "Notifications On" })}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/user/report")}
              className="glass-pill-glow gap-2 px-5 py-2.5 text-sm"
            >
              <Plus size={16} className="text-[#7FFFD4]" />
              <span>{t("report.myReports.newReport")}</span>
            </button>
          </div>
        </header>

        {unreadNotifications > 0 && (
          <div className="glass-subcard mb-6 flex flex-wrap items-center justify-between gap-3 border-[#7FFFD4]/60 px-4 py-3 text-sm text-[#1E262C]">
            <div className="flex items-center gap-2.5">
              <Bell size={17} className="text-[#1E262C]" />
              <span className="font-medium">
                {t("report.notifications.genericAccountUpdate")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleClearNotifications()}
              className="text-xs font-semibold text-[#1E262C] underline"
            >
              {t("report.notifications.markRead")}
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50/85 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="glass-card flex items-center gap-3 p-8 text-sm text-[#3D4B56]">
            <Loader2 size={18} className="animate-spin text-[#1E262C]" />
            <span>{t("common.loading")}</span>
          </div>
        ) : reports.length === 0 ? (
          <div className="glass-card p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
              <FileCheck2 size={22} />
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#1E262C]">
              {t("report.myReports.emptyTitle")}
            </h2>
            <p className="mt-2 text-sm text-[#3D4B56]">
              {t("report.myReports.emptyDescription")}
            </p>
            <button
              type="button"
              onClick={() => navigate("/user/report")}
              className="glass-pill-glow mt-5 px-6 py-3 text-sm"
            >
              {t("report.myReports.newReport")}
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {reports.map((report) => (
              <button
                key={report.report_id}
                type="button"
                onClick={() => navigate(`/user/reports/${report.report_id}`)}
                className="glass-card group flex w-full flex-col gap-3 p-5 text-left transition hover:border-[#5CE1E6]/80 hover:bg-white/35 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#1E262C]">
                      {report.reference_number}
                    </span>
                    <ReportStatusBadge status={report.status} />
                    {report.urgent && <UrgentBadge />}
                    {report.needs_human_review && <NeedsReviewBadge />}
                    {(report.unread_for_user ?? 0) > 0 && (
                      <span className="rounded-full bg-[#1E262C] px-2.5 py-0.5 text-[10px] font-bold text-[#7FFFD4]">
                        {t("report.notifications.newUpdate")}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#495863]">
                    {t("report.myReports.submittedOn", {
                      date: new Date(report.submitted_at).toLocaleDateString(),
                    })}
                  </p>
                </div>

                <ArrowRight
                  size={17}
                  className="shrink-0 text-[#1E262C] transition-transform group-hover:translate-x-1"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
