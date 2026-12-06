import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Clock, Loader2 } from "lucide-react";
import EmergencyDisclaimerBanner from "../../components/reports/EmergencyDisclaimerBanner";
import EvidenceAttachmentList from "../../components/reports/EvidenceAttachmentList";
import ReportConversationThread from "../../components/reports/ReportConversationThread";
import {
  NeedsReviewBadge,
  ReportStatusBadge,
  UrgentBadge,
} from "../../components/reports/ReportStatusBadge";
import {
  fetchMyReportDetail,
  markSurvivorReportSeen,
  sendSurvivorReportMessage,
  type ReportConversation,
  type ReportDetail,
  type ReportMessage,
  type ReportMessageKind,
} from "../../api/reportApi";
import socket from "../../services/socket";

export default function ReportDetailPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [report, setReport] = useState<ReportDetail | null>(null);
  const [conversation, setConversation] = useState<ReportConversation | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDetail = useCallback(async () => {
    if (!reportId) return;
    try {
      const data = await fetchMyReportDetail(reportId);
      setReport(data.report);
      setConversation(data.conversation);
      setError("");
      await markSurvivorReportSeen(reportId).catch(() => {});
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
      status?: ReportDetail["status"];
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
      void markSurvivorReportSeen(reportId).catch(() => {});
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

  const handleSendText = async (payload: {
    text: string;
    message_kind: ReportMessageKind;
    reply_to?: string | null;
  }) => {
    if (!reportId) return;
    const res = await sendSurvivorReportMessage(
      reportId,
      payload.text,
      payload.reply_to,
    );
    setReport(res.report);
    setConversation(res.conversation);
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-transparent text-[#1E262C]">
        <div className="flex items-center gap-3 text-sm text-[#3D4B56]">
          <Loader2 size={18} className="animate-spin text-[#1E262C]" />
          <span>{t("common.loading")}</span>
        </div>
      </main>
    );
  }

  if (error || !report) {
    return (
      <main className="min-h-screen bg-transparent px-4 py-10 text-[#1E262C]">
        <div className="glass-card mx-auto max-w-2xl border-red-300/60 p-6 text-center">
          <p className="text-sm text-red-700">
            {error || t("report.errors.loadDetailFailed")}
          </p>
          <button
            type="button"
            onClick={() => navigate("/user/reports")}
            className="glass-pill-glow mt-4 px-5 py-2 text-sm"
          >
            {t("report.myReports.title")}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-7 sm:py-10">
        <button
          type="button"
          onClick={() => navigate("/user/reports")}
          className="glass-pill-secondary gap-2 px-4 py-2 text-xs"
        >
          <ArrowLeft size={15} />
          <span>{t("report.myReports.title")}</span>
        </button>

        <header className="glass-card p-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-lg font-bold text-[#1E262C]">
              {report.reference_number}
            </span>
            <ReportStatusBadge status={report.status} />
            {report.urgent && <UrgentBadge />}
            {report.needs_human_review && <NeedsReviewBadge />}
          </div>

          <p className="mt-2 text-xs text-[#495863]">
            {t("report.myReports.submittedOn", {
              date: new Date(report.submitted_at).toLocaleString(),
            })}
          </p>

          {report.status === "Referred" && report.referral_info?.service_name && (
            <div className="glass-subcard mt-4 border-sky-300/60 bg-sky-50/70 p-4 text-sm text-sky-950">
              <p className="font-semibold">
                {t("report.detail.referredTo")}: {report.referral_info.service_name}
              </p>
              {report.referral_info.notes && (
                <p className="mt-1 text-xs leading-5">
                  {report.referral_info.notes}
                </p>
              )}
            </div>
          )}
        </header>

        {/* Submitted Information */}
        <section className="glass-card p-6">
          <h2 className="text-base font-bold text-[#1E262C]">
            {t("report.detail.submittedInfo")}
          </h2>

          <div className="mt-4 space-y-3 text-sm">
            {report.content.short_message && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.urgent.messageLabel")}
                </p>
                <p className="mt-1 whitespace-pre-wrap">
                  {report.content.short_message}
                </p>
              </div>
            )}
            {report.content.location_text && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.urgent.locationLabel")}
                </p>
                <p className="mt-1">{report.content.location_text}</p>
              </div>
            )}
            {report.content.preferred_safe_contact && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.urgent.safeContactLabel")}
                </p>
                <p className="mt-1">{report.content.preferred_safe_contact}</p>
              </div>
            )}
            {report.content.what_happened && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.form.whatHappened")}
                </p>
                <p className="mt-1 whitespace-pre-wrap">
                  {report.content.what_happened}
                </p>
              </div>
            )}
            {report.content.where && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.form.where")}
                </p>
                <p className="mt-1">{report.content.where}</p>
              </div>
            )}
            {report.content.when_text && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.form.when")}
                </p>
                <p className="mt-1">{report.content.when_text}</p>
              </div>
            )}
            {report.content.who_involved && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.form.whoInvolved")}
                </p>
                <p className="mt-1">{report.content.who_involved}</p>
              </div>
            )}
            {report.content.additional_details && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.form.additionalDetails")}
                </p>
                <p className="mt-1 whitespace-pre-wrap">
                  {report.content.additional_details}
                </p>
              </div>
            )}
            {report.content.letter_title && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.letter.titleLabel")}
                </p>
                <p className="mt-1 font-semibold">{report.content.letter_title}</p>
              </div>
            )}
            {report.content.letter_body && (
              <div>
                <p className="text-xs font-semibold uppercase text-[#495863]">
                  {t("report.letter.bodyLabel")}
                </p>
                <p className="mt-1 whitespace-pre-wrap">
                  {report.content.letter_body}
                </p>
              </div>
            )}
          </div>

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

        {/* Status Timeline */}
        <section className="glass-card p-6">
          <h2 className="text-base font-bold text-[#1E262C]">
            {t("report.detail.statusHistory")}
          </h2>
          <div className="mt-4 space-y-3">
            {report.status_history.map((entry, idx) => (
              <div
                key={`${entry.changed_at}-${idx}`}
                className="flex items-start gap-3 text-sm"
              >
                <Clock size={15} className="mt-1 shrink-0 text-[#5CE1E6]" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <ReportStatusBadge status={entry.status} />
                    <span className="text-xs text-[#495863]">
                      {new Date(entry.changed_at).toLocaleString()}
                    </span>
                  </div>
                  {entry.note && (
                    <p className="mt-1 text-xs text-[#3D4B56]">{entry.note}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Private Reviewer Conversation */}
        <section className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-[#1E262C]">
              {t("report.detail.conversationTitle")}
            </h2>
            <p className="text-xs text-[#495863]">
              {t("report.detail.conversationSubtitle")}
            </p>
          </div>

          <ReportConversationThread
            reportId={report.report_id}
            actorRole="user"
            actorId={report.safelink_id}
            messages={conversation?.messages ?? []}
            disabled={report.status === "Closed"}
            disabledReason={t("report.chat.closedNotice")}
            onSendText={handleSendText}
            onVoiceUploaded={loadDetail}
          />
        </section>

        <EmergencyDisclaimerBanner />
      </div>
    </main>
  );
}
