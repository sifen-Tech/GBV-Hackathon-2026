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
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-4xl px-4 py-7 sm:px-7 sm:py-9">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
              {t("report.myReports.eyebrow")}
            </p>
            <h1 className="mt-2 text-2xl font-bold text-[#173B28] sm:text-3xl">
              {t("report.myReports.title")}
            </h1>
            <p className="mt-1.5 text-sm text-[#607568]">
              {t("report.myReports.subtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={updatingMute}
              onClick={() => void handleToggleMuted()}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                notificationsMuted
                  ? "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-[#DCE8D9] bg-white text-[#173B28] hover:bg-[#E7F1E3]"
              }`}
            >
              {notificationsMuted ? <BellOff size={15} /> : <Bell size={15} className="text-[#2F8F4E]" />}
              <span>
                {notificationsMuted
                  ? t("report.notifications.mutedLabel", { defaultValue: "Notifications Muted" })
                  : t("report.notifications.activeLabel", { defaultValue: "Notifications On" })}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/user/report")}
              className="inline-flex items-center gap-2 rounded-xl bg-[#176B3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2F8F4E]"
            >
              <Plus size={16} />
              <span>{t("report.myReports.newReport")}</span>
            </button>
          </div>
        </header>

        {unreadNotifications > 0 && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#BBD8C0] bg-[#E7F1E3] px-4 py-3 text-sm text-[#173B28]">
            <div className="flex items-center gap-2.5">
              <Bell size={17} className="text-[#176B3A]" />
              <span className="font-medium">
                {t("report.notifications.genericAccountUpdate")}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleClearNotifications()}
              className="text-xs font-semibold text-[#176B3A] underline"
            >
              {t("report.notifications.markRead")}
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-3 rounded-2xl border border-[#DCE8D9] bg-white p-8 text-sm text-[#607568]">
            <Loader2 size={18} className="animate-spin text-[#2F8F4E]" />
            <span>{t("common.loading")}</span>
          </div>
        ) : reports.length === 0 ? (
          <div className="rounded-3xl border border-[#DCE8D9] bg-white p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
              <FileCheck2 size={22} />
            </div>
            <h2 className="mt-4 text-lg font-bold text-[#173B28]">
              {t("report.myReports.emptyTitle")}
            </h2>
            <p className="mt-2 text-sm text-[#607568]">
              {t("report.myReports.emptyDescription")}
            </p>
            <button
              type="button"
              onClick={() => navigate("/user/report")}
              className="mt-5 rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
            >
              {t("report.myReports.newReport")}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((report) => (
              <button
                key={report.report_id}
                type="button"
                onClick={() => navigate(`/user/reports/${report.report_id}`)}
                className="group flex w-full flex-col gap-3 rounded-2xl border border-[#DCE8D9] bg-white p-5 text-left transition hover:border-[#2F8F4E] hover:bg-[#FAFBF7] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#176B3A]">
                      {report.reference_number}
                    </span>
                    <ReportStatusBadge status={report.status} />
                    {report.urgent && <UrgentBadge />}
                    {report.needs_human_review && <NeedsReviewBadge />}
                    {(report.unread_for_user ?? 0) > 0 && (
                      <span className="rounded-full bg-[#2F8F4E] px-2 py-0.5 text-[10px] font-bold text-white">
                        {t("report.notifications.newUpdate")}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#607568]">
                    {t("report.myReports.submittedOn", {
                      date: new Date(report.submitted_at).toLocaleDateString(),
                    })}
                  </p>
                </div>

                <ArrowRight
                  size={17}
                  className="shrink-0 text-[#2F8F4E] transition-transform group-hover:translate-x-1"
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
