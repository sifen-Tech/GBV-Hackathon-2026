import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderOpen,
  Inbox,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import QuickExit from "../components/QuickExit";
import {
  NeedsReviewBadge,
  ReportStatusBadge,
  UrgentBadge,
} from "../components/reports/ReportStatusBadge";
import { fetchReviewerDashboard, logoutUnified } from "../api/authApi";
import {
  claimReviewerReport,
  fetchReviewerAssignedReports,
  fetchReviewerQueue,
  type ReportSummary,
  type ReporterRole,
} from "../api/reportApi";
import { useVoiceRecorder } from "../context/VoiceRecorderContext";
import socket from "../services/socket";

type ReviewerGroup = "new" | "under_review" | "waiting" | "completed";

export default function ReviewerDashboard() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { cancelRecording } = useVoiceRecorder();

  const [reviewerId, setReviewerId] = useState("");
  const [reviewerName, setReviewerName] = useState("");
  const [queue, setQueue] = useState<ReportSummary[]>([]);
  const [assigned, setAssigned] = useState<ReportSummary[]>([]);
  const [activeGroup, setActiveGroup] = useState<ReviewerGroup>("new");
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadWorkspace = useCallback(async () => {
    try {
      const [queueList, assignedList] = await Promise.all([
        fetchReviewerQueue(),
        fetchReviewerAssignedReports(),
      ]);
      setQueue(queueList);
      setAssigned(assignedList);
      setError("");
    } catch {
      setError(t("report.errors.loadReviewerQueueFailed"));
    }
  }, [t]);

  useEffect(() => {
    let cancelled = false;
    fetchReviewerDashboard()
      .then(async (data) => {
        if (cancelled) return;
        setReviewerId(data.reviewer.reviewer_id);
        setReviewerName(data.reviewer.name);
        await loadWorkspace();
      })
      .catch(() => {
        if (!cancelled) {
          void logoutUnified().finally(() =>
            navigate("/login", { replace: true }),
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [navigate, loadWorkspace]);

  useEffect(() => {
    if (!reviewerId) return;

    const join = () => socket.emit("join_reviewer_workspace");
    if (socket.connected) join();
    else socket.connect();
    socket.on("connect", join);

    const handleRefresh = () => {
      void loadWorkspace();
    };

    socket.on("report_queue_updated", handleRefresh);
    socket.on("report_updated", handleRefresh);

    return () => {
      socket.off("connect", join);
      socket.off("report_queue_updated", handleRefresh);
      socket.off("report_updated", handleRefresh);
    };
  }, [reviewerId, loadWorkspace]);

  const handleLogout = async () => {
    cancelRecording();
    await logoutUnified();
    navigate("/login", { replace: true });
  };

  const handleClaim = async (reportId: string) => {
    setClaimingId(reportId);
    setError("");
    try {
      await claimReviewerReport(reportId);
      await loadWorkspace();
      navigate(`/reviewer/reports/${reportId}`);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        setError(t("report.reviewer.alreadyClaimed"));
        await loadWorkspace();
      } else {
        setError(t("report.errors.claimFailed"));
      }
    } finally {
      setClaimingId(null);
    }
  };

  const roleLabel = (role: ReporterRole, other?: string) => {
    if (role === "other" && other) return other;
    if (role === "witness") return t("report.roles.witness");
    if (role === "on_behalf") return t("report.roles.onBehalf");
    if (role === "other") return t("report.roles.other");
    return t("report.roles.survivor");
  };

  const newAssigned = assigned.filter(
    (r) => r.status === "Submitted" || r.status === "Received",
  );
  const underReview = assigned.filter((r) => r.status === "Under Review");
  const waiting = assigned.filter(
    (r) => r.status === "Additional Information Requested",
  );
  const completed = assigned.filter(
    (r) => r.status === "Referred" || r.status === "Closed",
  );

  const groups: Array<{
    id: ReviewerGroup;
    labelKey: string;
    count: number;
    icon: typeof Inbox;
  }> = [
    {
      id: "new",
      labelKey: "report.reviewer.groups.new",
      count: queue.length + newAssigned.length,
      icon: Inbox,
    },
    {
      id: "under_review",
      labelKey: "report.reviewer.groups.underReview",
      count: underReview.length,
      icon: FolderOpen,
    },
    {
      id: "waiting",
      labelKey: "report.reviewer.groups.waiting",
      count: waiting.length,
      icon: Clock,
    },
    {
      id: "completed",
      labelKey: "report.reviewer.groups.completed",
      count: completed.length,
      icon: CheckCircle2,
    },
  ];

  const renderAssignedList = (items: ReportSummary[]) => {
    if (items.length === 0) {
      return (
        <div className="rounded-2xl border border-[#DCE8D9] bg-white p-8 text-center text-sm text-[#607568]">
          {t("report.reviewer.emptyGroup")}
        </div>
      );
    }

    return (
      <div className="space-y-3">
        {items.map((report) => (
          <button
            key={report.report_id}
            type="button"
            onClick={() => navigate(`/reviewer/reports/${report.report_id}`)}
            className="group flex w-full flex-col gap-3 rounded-2xl border border-[#DCE8D9] bg-white p-5 text-left transition hover:border-[#2F8F4E] hover:bg-[#FAFBF7] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-[#176B3A]">
                  {report.reference_number}
                </span>
                <ReportStatusBadge status={report.status} />
                {report.urgent && <UrgentBadge />}
                {report.needs_human_review && <NeedsReviewBadge />}
              </div>
              <div className="flex flex-wrap gap-3 text-xs text-[#607568]">
                <span>
                  {t("report.reviewer.roleLabel")}:{" "}
                  {roleLabel(report.reporter_role, report.reporter_role_other)}
                </span>
                <span>•</span>
                <span>
                  {new Date(report.submitted_at).toLocaleString()}
                </span>
              </div>
            </div>

            <ArrowRight
              size={17}
              className="shrink-0 text-[#2F8F4E] transition-transform group-hover:translate-x-1"
            />
          </button>
        ))}
      </div>
    );
  };

  return (
    <main className="min-h-screen bg-[#FAFBF7] px-4 py-8 text-[#173B28] sm:px-7">
      <QuickExit />

      <div className="mx-auto max-w-6xl space-y-6 pt-8 sm:pt-4">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <img
              src="/safelink-logo.png"
              alt={t("common.logoAlt")}
              className="h-10 w-10 object-contain"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#2F8F4E]">
                SafeLink · {reviewerId || t("auth.reviewer.roleName")}
              </p>
              <h1 className="text-2xl font-bold text-[#173B28]">
                {t("auth.reviewer.heading")}
              </h1>
              {reviewerName && (
                <p className="text-xs text-[#607568]">
                  {t("auth.reviewer.welcome", { name: reviewerName })}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void loadWorkspace()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-2.5 text-sm font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
            >
              <RefreshCw size={15} />
              <span>{t("report.reviewer.refresh")}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-white px-4 py-2.5 text-sm font-semibold text-[#173B28] transition hover:border-[#AFCDAF] hover:bg-[#F4F7F2]"
            >
              <LogOut size={16} />
              <span>{t("common.logOut")}</span>
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {/* Group Tabs */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {groups.map((grp) => {
            const Icon = grp.icon;
            const active = activeGroup === grp.id;
            return (
              <button
                key={grp.id}
                type="button"
                onClick={() => setActiveGroup(grp.id)}
                className={`flex items-center justify-between rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-[#176B3A] bg-[#E7F1E3] shadow-sm"
                    : "border-[#DCE8D9] bg-white hover:bg-[#F5F8F3]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      active
                        ? "bg-[#176B3A] text-white"
                        : "bg-[#E7F1E3] text-[#176B3A]"
                    }`}
                  >
                    <Icon size={18} />
                  </div>
                  <span className="text-sm font-semibold text-[#173B28]">
                    {t(grp.labelKey)}
                  </span>
                </div>
                <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-[#176B3A]">
                  {grp.count}
                </span>
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex items-center gap-3 rounded-2xl border border-[#DCE8D9] bg-white p-8 text-sm text-[#607568]">
            <Loader2 size={18} className="animate-spin text-[#2F8F4E]" />
            <span>{t("common.loading")}</span>
          </div>
        ) : activeGroup === "new" ? (
          <div className="space-y-6">
            {/* Incoming Unclaimed Queue (no content until claimed) */}
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-[#2F8F4E]" />
                <h2 className="text-base font-bold text-[#173B28]">
                  {t("report.reviewer.incomingQueueTitle")}
                </h2>
              </div>
              <p className="text-xs text-[#607568]">
                {t("report.reviewer.incomingQueueNotice")}
              </p>

              {queue.length === 0 ? (
                <div className="rounded-2xl border border-[#DCE8D9] bg-white p-6 text-sm text-[#607568]">
                  {t("report.reviewer.noUnclaimed")}
                </div>
              ) : (
                <div className="space-y-3">
                  {queue.map((item) => (
                    <div
                      key={item.report_id}
                      className="flex flex-col gap-4 rounded-2xl border border-[#DCE8D9] bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[#176B3A]">
                            {item.reference_number}
                          </span>
                          <ReportStatusBadge status={item.status} />
                          {item.urgent && <UrgentBadge />}
                          {item.needs_human_review && <NeedsReviewBadge />}
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-[#607568]">
                          <span>
                            {t("report.reviewer.roleLabel")}:{" "}
                            {roleLabel(
                              item.reporter_role,
                              item.reporter_role_other,
                            )}
                          </span>
                          <span>•</span>
                          <span>
                            {new Date(item.submitted_at).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleClaim(item.report_id)}
                        disabled={claimingId === item.report_id}
                        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#176B3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2F8F4E] disabled:opacity-60"
                      >
                        {claimingId === item.report_id && (
                          <Loader2 size={14} className="animate-spin" />
                        )}
                        <span>{t("report.reviewer.claimButton")}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Claimed New/Received Reports */}
            {newAssigned.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-base font-bold text-[#173B28]">
                  {t("report.reviewer.claimedNewTitle")}
                </h2>
                {renderAssignedList(newAssigned)}
              </section>
            )}
          </div>
        ) : activeGroup === "under_review" ? (
          renderAssignedList(underReview)
        ) : activeGroup === "waiting" ? (
          renderAssignedList(waiting)
        ) : (
          renderAssignedList(completed)
        )}
      </div>
    </main>
  );
}
