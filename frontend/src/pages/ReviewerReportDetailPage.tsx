import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  ClipboardList,
  Lock,
  Loader2,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import QuickExit from "../components/QuickExit";
import EvidenceAttachmentList from "../components/reports/EvidenceAttachmentList";
import ReportConversationThread from "../components/reports/ReportConversationThread";
import ResponderLocationMap from "../components/reports/ResponderLocationMap";
import {
  NeedsReviewBadge,
  ReportStatusBadge,
  UrgentBadge,
} from "../components/reports/ReportStatusBadge";
import { logoutUnified } from "../api/authApi";
import {
  fetchReviewerReportDetail,
  recordReviewerAction,
  sendReviewerReportMessage,
  updateReviewerReportStatus,
  type ReportAuditEntry,
  type ReportConversation,
  type ReportDetail,
  type ReportMessage,
  type ReportMessageKind,
  type ReportStatus,
  type ReporterRole,
} from "../api/reportApi";
import { useVoiceRecorder } from "../context/VoiceRecorderContext";
import { getAuthId } from "../services/auth";
import socket from "../services/socket";

const STATUS_OPTIONS: Array<Exclude<ReportStatus, "Submitted">> = [
  "Received",
  "Under Review",
  "Additional Information Requested",
  "Referred",
  "Closed",
];

export default function ReviewerReportDetailPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { cancelRecording } = useVoiceRecorder();
  const reviewerId = getAuthId();

  const [report, setReport] = useState<ReportDetail | null>(null);
  const [conversation, setConversation] = useState<ReportConversation | null>(
    null,
  );
  const [auditLogs, setAuditLogs] = useState<ReportAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Status update form
  const [nextStatus, setNextStatus] =
    useState<Exclude<ReportStatus, "Submitted">>("Under Review");
  const [statusNote, setStatusNote] = useState("");
  const [referralService, setReferralService] = useState("");
  const [referralNotes, setReferralNotes] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Internal action note (private to reviewers, never visible to user)
  const [actionNote, setActionNote] = useState("");
  const [savingAction, setSavingAction] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!reportId) return;
    try {
      const data = await fetchReviewerReportDetail(reportId);
      setReport(data.report);
      setConversation(data.conversation);
      setAuditLogs(data.audit_logs || []);
      if (data.report.status !== "Submitted") {
        setNextStatus(data.report.status);
      }
      setError("");
    } catch {
      setError(t("report.errors.loadDetailFailed"));
    } finally {
      setLoading(false);
    }
  }, [reportId, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!reportId) return;

    const join = () => socket.emit("join_report", reportId);
    if (socket.connected) join();
    else socket.connect();
    socket.on("connect", join);

    const handleNewMessage = (payload: {
      report_id?: string;
      message?: ReportMessage;
      status?: ReportStatus;
    }) => {
      if (payload?.report_id !== reportId || !payload.message) return;
      setConversation((prev) => {
        if (!prev) return prev;
        if (
          prev.messages.some((m) => m.message_id === payload.message!.message_id)
        ) {
          return prev;
        }
        return { ...prev, messages: [...prev.messages, payload.message!] };
      });
      if (payload.status) {
        setReport((prev) =>
          prev ? { ...prev, status: payload.status! } : prev,
        );
      }
    };

    const handleUpdated = (payload: { report_id?: string }) => {
      if (payload?.report_id === reportId) {
        void loadDetail();
      }
    };

    socket.on("report_new_message", handleNewMessage);
    socket.on("report_updated", handleUpdated);

    return () => {
      socket.emit("leave_report", reportId);
      socket.off("connect", join);
      socket.off("report_new_message", handleNewMessage);
      socket.off("report_updated", handleUpdated);
    };
  }, [reportId, loadDetail]);

  const handleLogout = async () => {
    cancelRecording();
    await logoutUnified();
    navigate("/login", { replace: true });
  };

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportId) return;
    setUpdatingStatus(true);
    setError("");
    try {
      const updated = await updateReviewerReportStatus(reportId, {
        status: nextStatus,
        note: statusNote.trim() || undefined,
        referral_service_name:
          nextStatus === "Referred" ? referralService.trim() : undefined,
        referral_notes:
          nextStatus === "Referred" ? referralNotes.trim() : undefined,
      });
      setReport(updated);
      setStatusNote("");
      await loadDetail();
    } catch {
      setError(t("report.errors.statusUpdateFailed"));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRecordAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportId || !actionNote.trim()) return;
    setSavingAction(true);
    setError("");
    try {
      const updated = await recordReviewerAction(reportId, actionNote.trim());
      setReport(updated);
      setActionNote("");
      await loadDetail();
    } catch {
      setError(t("report.errors.recordActionFailed"));
    } finally {
      setSavingAction(false);
    }
  };

  const handleSendText = async (payload: {
    text: string;
    message_kind: ReportMessageKind;
    reply_to?: string | null;
  }) => {
    if (!reportId) return;
    const res = await sendReviewerReportMessage(reportId, payload);
    setReport(res.report);
    setConversation(res.conversation);
    await loadDetail();
  };

  const roleLabel = (role: ReporterRole, other?: string) => {
    if (role === "other" && other) return other;
    if (role === "witness") return t("report.roles.witness");
    if (role === "on_behalf") return t("report.roles.onBehalf");
    if (role === "other") return t("report.roles.other");
    return t("report.roles.survivor");
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-transparent text-[#1E262C]">
        <div className="glass-card flex items-center gap-3 px-6 py-4 text-sm text-[#455A64]">
          <Loader2 size={18} className="animate-spin text-[#5CE1E6]" />
          <span>{t("common.loading")}</span>
        </div>
      </main>
    );
  }

  if (!report) {
    return (
      <main className="min-h-screen bg-transparent px-4 py-10 text-[#1E262C]">
        <div className="glass-card-elevated mx-auto max-w-xl p-6 text-center">
          <div className="mb-4 flex justify-end">
            <QuickExit inline />
          </div>
          <p className="text-sm text-red-700">
            {error || t("report.errors.loadDetailFailed")}
          </p>
          <button
            type="button"
            onClick={() => navigate("/reviewer/dashboard")}
            className="glass-pill-glow mt-4 px-5 py-2 text-sm font-semibold"
          >
            {t("auth.reviewer.heading")}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-transparent px-4 py-8 text-[#1E262C] sm:px-7">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="glass-nav flex flex-wrap items-center justify-between gap-3 rounded-full px-5 py-3">
          <button
            type="button"
            onClick={() => navigate("/reviewer/dashboard")}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#1E262C] hover:underline"
          >
            <ArrowLeft size={16} />
            <span>{t("auth.reviewer.heading")}</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleLogout}
              className="glass-pill-secondary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#1E262C]"
            >
              <LogOut size={15} />
              <span>{t("common.logOut")}</span>
            </button>
            <QuickExit inline />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-red-300/60 bg-red-50/75 px-4 py-3 text-sm text-red-700 backdrop-blur-sm"
          >
            {error}
          </div>
        )}

        {/* Report Header (SAFE ID only) */}
        <header className="glass-card-elevated p-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-xl font-bold text-[#1E262C]">
              {report.reference_number}
            </span>
            <ReportStatusBadge status={report.status} />
            {report.urgent && <UrgentBadge />}
            {report.needs_human_review && <NeedsReviewBadge />}
          </div>

          <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#455A64]">
            <span>
              {t("report.reviewer.safeId")}:{" "}
              <strong className="font-mono text-[#1E262C]">
                {report.safelink_id}
              </strong>
            </span>
            <span>•</span>
            <span>
              {t("report.reviewer.roleLabel")}:{" "}
              <strong className="text-[#1E262C]">
                {roleLabel(report.reporter_role, report.reporter_role_other)}
              </strong>
            </span>
            <span>•</span>
            <span>{new Date(report.submitted_at).toLocaleString()}</span>
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Left column: Report content, Evidence, Secure Chat */}
          <div className="space-y-6">
            <section className="glass-card p-6">
              <h2 className="text-base font-bold text-[#1E262C]">
                {t("report.detail.submittedInfo")}
              </h2>

              <div className="mt-4 space-y-3 text-sm text-[#1E262C]">
                {report.content.short_message && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.urgent.messageLabel")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.short_message}
                    </p>
                  </div>
                )}
                {report.content.location_text && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.urgent.locationLabel")}
                    </p>
                    <p className="mt-1">{report.content.location_text}</p>
                  </div>
                )}
                {report.content.preferred_safe_contact && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.urgent.safeContactLabel")}
                    </p>
                    <p className="mt-1">
                      {report.content.preferred_safe_contact}
                    </p>
                  </div>
                )}
                {report.content.what_happened && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.form.whatHappened")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.what_happened}
                    </p>
                  </div>
                )}
                {report.content.where && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.form.where")}
                    </p>
                    <p className="mt-1">{report.content.where}</p>
                  </div>
                )}
                {report.content.when_text && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.form.when")}
                    </p>
                    <p className="mt-1">{report.content.when_text}</p>
                  </div>
                )}
                {report.content.who_involved && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.form.whoInvolved")}
                    </p>
                    <p className="mt-1">{report.content.who_involved}</p>
                  </div>
                )}
                {report.content.additional_details && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.form.additionalDetails")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.additional_details}
                    </p>
                  </div>
                )}
                {report.content.letter_title && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.letter.titleLabel")}
                    </p>
                    <p className="mt-1 font-semibold">
                      {report.content.letter_title}
                    </p>
                  </div>
                )}
                {report.content.letter_body && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#455A64]">
                      {t("report.letter.bodyLabel")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.letter_body}
                    </p>
                  </div>
                )}
              </div>

              {report.screening && (
                <div className="glass-subcard mt-5 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#455A64]">
                    {t("report.reviewer.screeningSummaryTitle")}
                  </p>
                  <p className="mt-1 text-xs text-[#455A64]">
                    {t("report.reviewer.screeningNeutralNote")}
                  </p>
                  <p className="mt-2 text-sm font-medium text-[#1E262C]">
                    {report.screening.outcome === "unclear"
                      ? t("report.reviewer.screeningUnclear")
                      : t("report.reviewer.screeningPotential")}
                  </p>
                  {report.screening.answers.q6_brief_description && (
                    <p className="mt-2 whitespace-pre-wrap text-xs text-[#455A64]">
                      {report.screening.answers.q6_brief_description}
                    </p>
                  )}
                </div>
              )}

              <div className="mt-5 border-t border-white/35 pt-4">
                <h3 className="mb-2.5 text-sm font-semibold text-[#1E262C]">
                  {t("report.evidence.title")}
                </h3>
                <EvidenceAttachmentList
                  attachments={report.attachments}
                  scope="report"
                  ownerRecordId={report.report_id}
                />
              </div>
            </section>

            {report.gps_location && (
              <ResponderLocationMap
                gpsLocation={report.gps_location}
                locationText={report.content.location_text}
              />
            )}

            {/* Secure Chat with Reporter */}
            <section className="space-y-2.5">
              <h2 className="text-base font-bold text-[#1E262C]">
                {t("report.reviewer.chatTitle")}
              </h2>
              <ReportConversationThread
                reportId={report.report_id}
                actorRole="reviewer"
                actorId={reviewerId}
                messages={conversation?.messages ?? []}
                onSendText={handleSendText}
                onVoiceUploaded={loadDetail}
              />
            </section>
          </div>

          {/* Right column: Status Update, Internal Actions, Audit Log */}
          <div className="space-y-6">
            {/* Update Status */}
            <section className="glass-card p-6">
              <div className="flex items-center gap-2">
                <ShieldCheck size={18} className="text-[#5CE1E6]" />
                <h2 className="text-base font-bold text-[#1E262C]">
                  {t("report.reviewer.updateStatusTitle")}
                </h2>
              </div>

              <form onSubmit={handleStatusUpdate} className="mt-4 space-y-3">
                <select
                  value={nextStatus}
                  onChange={(e) =>
                    setNextStatus(
                      e.target.value as Exclude<ReportStatus, "Submitted">,
                    )
                  }
                  className="glass-input w-full px-3.5 py-2.5 text-sm text-[#1E262C]"
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                {nextStatus === "Referred" && (
                  <div className="glass-subcard space-y-2.5 border-sky-300/60 p-3.5">
                    <input
                      type="text"
                      required
                      value={referralService}
                      onChange={(e) => setReferralService(e.target.value)}
                      placeholder={t("report.reviewer.referralServicePlaceholder")}
                      className="glass-input w-full px-3 py-2 text-sm text-[#1E262C]"
                    />
                    <textarea
                      rows={2}
                      value={referralNotes}
                      onChange={(e) => setReferralNotes(e.target.value)}
                      placeholder={t("report.reviewer.referralNotesPlaceholder")}
                      className="glass-input w-full px-3 py-2 text-sm text-[#1E262C]"
                    />
                  </div>
                )}

                <textarea
                  rows={2}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder={t("report.reviewer.statusNotePlaceholder")}
                  className="glass-input w-full px-3.5 py-2.5 text-sm text-[#1E262C]"
                />

                <button
                  type="submit"
                  disabled={updatingStatus}
                  className="glass-pill-glow inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                >
                  {updatingStatus && (
                    <Loader2 size={14} className="animate-spin" />
                  )}
                  <span>{t("report.reviewer.saveStatus")}</span>
                </button>
              </form>
            </section>

            {/* Internal Reviewer Actions (hidden from survivor) */}
            <section className="glass-card p-6">
              <div className="flex items-center gap-2">
                <Lock size={16} className="text-[#1E262C]" />
                <h2 className="text-base font-bold text-[#1E262C]">
                  {t("report.reviewer.internalActionsTitle")}
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#455A64]">
                {t("report.reviewer.internalActionsNotice")}
              </p>

              <form onSubmit={handleRecordAction} className="mt-3 space-y-2.5">
                <textarea
                  rows={3}
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  placeholder={t("report.reviewer.internalActionPlaceholder")}
                  className="glass-input w-full px-3.5 py-2.5 text-sm text-[#1E262C]"
                />
                <button
                  type="submit"
                  disabled={!actionNote.trim() || savingAction}
                  className="glass-pill-secondary inline-flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#1E262C] disabled:opacity-50"
                >
                  {savingAction && <Loader2 size={14} className="animate-spin" />}
                  <span>{t("report.reviewer.recordActionButton")}</span>
                </button>
              </form>

              <div className="mt-4 space-y-2">
                {(report.internal_actions ?? []).map((act) => (
                  <div
                    key={act.action_id}
                    className="glass-subcard p-3 text-xs"
                  >
                    <p className="text-[#1E262C]">{act.note}</p>
                    <p className="mt-1 text-[11px] text-[#455A64]">
                      {act.reviewer_id} ·{" "}
                      {new Date(act.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Audit Trail */}
            <section className="glass-card p-6">
              <div className="flex items-center gap-2">
                <ClipboardList size={16} className="text-[#5CE1E6]" />
                <h2 className="text-base font-bold text-[#1E262C]">
                  {t("report.reviewer.auditTitle")}
                </h2>
              </div>

              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                {auditLogs.map((entry) => (
                  <div
                    key={entry.audit_id}
                    className="glass-subcard px-3 py-2 text-xs"
                  >
                    <p className="font-semibold text-[#1E262C]">
                      {entry.action}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#455A64]">
                      {entry.actor_role} ({entry.actor_id}) ·{" "}
                      {new Date(entry.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
