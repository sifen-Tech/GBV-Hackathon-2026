import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  ShieldAlert,
  Upload,
} from "lucide-react";
import axios from "axios";
import EmergencyDisclaimerBanner from "../../components/reports/EmergencyDisclaimerBanner";
import EvidenceAttachmentList from "../../components/reports/EvidenceAttachmentList";
import {
  NeedsReviewBadge,
  ReportStatusBadge,
  UrgentBadge,
} from "../../components/reports/ReportStatusBadge";
import QuickExit from "../../components/QuickExit";
import {
  fetchAnonymousReportAttachmentUrl,
  retrieveAnonymousReport,
  sendAnonymousReportMessage,
  uploadAnonymousReportAttachments,
  type ReportConversation,
  type ReportDetail,
} from "../../api/reportApi";
import { getAuthToken } from "../../services/auth";

export default function RetrieveAnonymousReportPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isLoggedIn = Boolean(getAuthToken());

  const [referenceNumber, setReferenceNumber] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [accessToken, setAccessToken] = useState("");
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [conversation, setConversation] = useState<ReportConversation | null>(
    null,
  );

  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState("");
  const [uploadingEvidence, setUploadingEvidence] = useState(false);

  const handleRetrieve = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!referenceNumber.trim() || !recoveryCode.trim()) {
      setError("Please enter both your report reference number and secret recovery code.");
      return;
    }

    setLoading(true);
    try {
      const res = await retrieveAnonymousReport(referenceNumber, recoveryCode);
      setAccessToken(res.access_token);
      setReport(res.report);
      setConversation(res.conversation);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            "Could not verify those credentials. If you lost your secret recovery code, recovery may not be possible.",
        );
      } else {
        setError("Could not retrieve the anonymous report.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report || !accessToken || !replyText.trim()) return;
    setSendingReply(true);
    setReplyFeedback("");
    try {
      const res = await sendAnonymousReportMessage(
        report.report_id,
        accessToken,
        replyText.trim(),
      );
      setReport(res.report);
      setConversation(res.conversation);
      setReplyText("");
      setReplyFeedback("Your update has been sent securely to the reviewer.");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setReplyFeedback(err.response?.data?.message || "Failed to send update.");
      } else {
        setReplyFeedback("Failed to send update.");
      }
    } finally {
      setSendingReply(false);
    }
  };

  const handleUploadEvidence = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!report || !accessToken || files.length === 0) return;

    setUploadingEvidence(true);
    setReplyFeedback("");
    try {
      const res = await uploadAnonymousReportAttachments(
        report.report_id,
        accessToken,
        files,
      );
      setReport(res.report);
      setReplyFeedback("Additional evidence uploaded securely.");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setReplyFeedback(
          err.response?.data?.message || "Failed to upload evidence.",
        );
      } else {
        setReplyFeedback("Failed to upload evidence.");
      }
    } finally {
      setUploadingEvidence(false);
    }
  };

  const handleClearView = () => {
    setAccessToken("");
    setReport(null);
    setConversation(null);
    setReplyText("");
    setReplyFeedback("");
  };

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      {!isLoggedIn && <QuickExit />}

      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              navigate(isLoggedIn ? "/user/dashboard" : "/support")
            }
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#176B3A] hover:underline"
          >
            <ArrowLeft size={16} />
            <span>{t("back")}</span>
          </button>

          {report && (
            <button
              type="button"
              onClick={handleClearView}
              className="rounded-xl border border-[#DCE8D9] bg-white px-3.5 py-2 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
            >
              Lock & Clear Screen
            </button>
          )}
        </div>

        {!report ? (
          <section className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
              <KeyRound size={22} />
            </div>

            <h1 className="mt-4 text-2xl font-bold text-[#173B28]">
              Retrieve Anonymous Report
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#607568]">
              Enter your report reference number and the secret recovery code you
              received when you submitted your anonymous GBV report.
            </p>

            <form onSubmit={handleRetrieve} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="anon-ref-input"
                  className="mb-1.5 block text-xs font-semibold text-[#173B28]"
                >
                  Report Reference Number
                </label>
                <input
                  id="anon-ref-input"
                  type="text"
                  required
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="RPT-2026-XXXXXX"
                  className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-3 font-mono text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="anon-code-input"
                  className="mb-1.5 block text-xs font-semibold text-[#173B28]"
                >
                  Secret Recovery Code
                </label>
                <input
                  id="anon-code-input"
                  type="password"
                  required
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
                  className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-3 font-mono text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/15"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#2F8F4E] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <>
                    <Lock size={16} />
                    <span>Retrieve Anonymous Report</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs leading-5 text-amber-950">
              <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-800" />
              <div>
                <p className="font-semibold">Lost your secret recovery code?</p>
                <p className="mt-1">
                  For your safety and anonymity, recovery codes are never stored in
                  plain text and are not linked to any personal identity. If you lose
                  your recovery code, recovery of that specific report may not be
                  possible. You can always submit a new report or speak with an advisor.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            <header className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-lg font-bold text-[#176B3A]">
                  {report.reference_number}
                </span>
                <ReportStatusBadge status={report.status} />
                {report.urgent && <UrgentBadge />}
                {report.needs_human_review && <NeedsReviewBadge />}
              </div>
              <p className="mt-2 text-xs text-[#607568]">
                Submitted on {new Date(report.submitted_at).toLocaleString()} ·
                Anonymous Case Access
              </p>

              {report.status === "Referred" && report.referral_info?.service_name && (
                <div className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
                  <p className="font-semibold">
                    Referred to: {report.referral_info.service_name}
                  </p>
                  {report.referral_info.notes && (
                    <p className="mt-1 text-xs">{report.referral_info.notes}</p>
                  )}
                </div>
              )}
            </header>

            <section className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-[#173B28]">
                Submitted Information
              </h2>
              <div className="mt-4 space-y-3 text-sm">
                {report.content.short_message && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      Urgent Message
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.short_message}
                    </p>
                  </div>
                )}
                {report.content.what_happened && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      What Happened
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.what_happened}
                    </p>
                  </div>
                )}
                {report.content.where && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      Location
                    </p>
                    <p className="mt-1">{report.content.where}</p>
                  </div>
                )}
                {report.content.when_text && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      When
                    </p>
                    <p className="mt-1">{report.content.when_text}</p>
                  </div>
                )}
                {report.content.letter_body && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      {report.content.letter_title || "Written Statement"}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.letter_body}
                    </p>
                  </div>
                )}
                {report.content.chat_summary && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      Chat Report Summary
                    </p>
                    <p className="mt-1 whitespace-pre-wrap">
                      {report.content.chat_summary}
                    </p>
                  </div>
                )}
                {report.content.included_advisor_summary && (
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      Included Advisor Conversation Content
                    </p>
                    <p className="mt-1 whitespace-pre-wrap rounded-xl bg-[#FAFBF7] p-3 text-xs">
                      {report.content.included_advisor_summary}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-5 border-t border-[#E5ECE2] pt-4">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#173B28]">
                    Submitted Evidence
                  </h3>
                  {report.status !== "Closed" && (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#BFD5C2] bg-[#FAFBF7] px-3 py-1.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]">
                      {uploadingEvidence ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Upload size={13} />
                      )}
                      <span>Attach Additional Evidence</span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,audio/*,video/*,application/pdf,.doc,.docx,.txt"
                        className="hidden"
                        disabled={uploadingEvidence}
                        onChange={handleUploadEvidence}
                      />
                    </label>
                  )}
                </div>
                <EvidenceAttachmentList
                  attachments={report.attachments}
                  scope="report"
                  ownerRecordId={report.report_id}
                  customFetchUrl={(attId) =>
                    fetchAnonymousReportAttachmentUrl(
                      report.report_id,
                      accessToken,
                      attId,
                    )
                  }
                />
              </div>
            </section>

            {/* Status History */}
            <section className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-[#173B28]">
                Case Status & Updates
              </h2>
              <div className="mt-4 space-y-3">
                {report.status_history.map((entry, idx) => (
                  <div
                    key={`${entry.changed_at}-${idx}`}
                    className="flex items-start gap-3 text-sm"
                  >
                    <Clock size={15} className="mt-1 shrink-0 text-[#2F8F4E]" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <ReportStatusBadge status={entry.status} />
                        <span className="text-xs text-[#607568]">
                          {new Date(entry.changed_at).toLocaleString()}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="mt-1 text-xs text-[#607568]">
                          {entry.note}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Reviewer Responses & Follow-up */}
            <section className="rounded-3xl border border-[#DCE8D9] bg-white p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <MessageSquare size={18} className="text-[#176B3A]" />
                <h2 className="text-base font-bold text-[#173B28]">
                  Reviewer Responses & Additional Information
                </h2>
              </div>

              <div className="mt-4 space-y-3">
                {(conversation?.messages ?? []).filter((m) => !m.deleted).length === 0 ? (
                  <p className="rounded-xl bg-[#FAFBF7] p-4 text-xs text-[#607568]">
                    No reviewer messages yet. Check back using your reference number
                    and secret recovery code to read updates.
                  </p>
                ) : (
                  (conversation?.messages ?? [])
                    .filter((m) => !m.deleted)
                    .map((msg) => (
                      <div
                        key={msg.message_id}
                        className={`rounded-2xl p-4 text-sm ${
                          msg.sender === "reviewer"
                            ? "border border-[#BBD8C0] bg-[#E7F1E3]/70 text-[#173B28]"
                            : "ml-6 border border-[#DCE8D9] bg-[#FAFBF7] text-[#173B28]"
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-[#5B6F62]">
                          <span>
                            {msg.sender === "reviewer"
                              ? "Authorized Reviewer"
                              : "You (Anonymous Reporter)"}
                          </span>
                          <span>
                            {new Date(msg.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap">{msg.text || "[Voice note]"}</p>
                      </div>
                    ))
                )}
              </div>

              {replyFeedback && (
                <p className="mt-3 rounded-xl bg-[#E7F1E3] px-3 py-2 text-xs font-medium text-[#176B3A]">
                  {replyFeedback}
                </p>
              )}

              {report.status !== "Closed" && (
                <form onSubmit={handleSendReply} className="mt-4 space-y-3">
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Provide additional information or reply to the reviewer..."
                    className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || !replyText.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#176B3A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2F8F4E] disabled:opacity-50"
                  >
                    <Send size={15} />
                    <span>{sendingReply ? "Sending..." : "Send Information"}</span>
                  </button>
                </form>
              )}
            </section>
          </div>
        )}

        <EmergencyDisclaimerBanner />
      </div>
    </main>
  );
}
