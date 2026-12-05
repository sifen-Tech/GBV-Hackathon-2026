import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { AlertTriangle, Ban, CheckCircle2, Flag, X } from "lucide-react";
import {
  CHAT_REPORT_CATEGORIES,
  submitChatReport,
  type ChatReportCategory,
} from "../../api/chatReportApi";

export interface ReportTargetMessage {
  message_id: string;
  sender: "user" | "advisor";
  text: string;
  type?: "text" | "audio";
}

interface ReportChatModalProps {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  reporterRole: "user" | "advisor";
  reportedLabel: string;
  targetMessage?: ReportTargetMessage | null;
  defaultBlockUser?: boolean;
  onSubmitted?: (result: { reportId: string; blocked: boolean }) => void;
}

export default function ReportChatModal({
  open,
  onClose,
  conversationId,
  reporterRole,
  reportedLabel,
  targetMessage = null,
  defaultBlockUser = false,
  onSubmitted,
}: ReportChatModalProps) {
  const [category, setCategory] = useState<ChatReportCategory>("Harassment");
  const [description, setDescription] = useState("");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [blockUser, setBlockUser] = useState(defaultBlockUser);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedResult, setSubmittedResult] = useState<{
    reportId: string;
    blocked: boolean;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setCategory("Harassment");
    setDescription("");
    setEvidenceNote("");
    setBlockUser(reporterRole === "advisor" ? defaultBlockUser : false);
    setError("");
    setSubmittedResult(null);
  }, [
    open,
    conversationId,
    targetMessage?.message_id,
    defaultBlockUser,
    reporterRole,
  ]);

  if (!open) return null;

  const isOther = category === "Other";
  const counterpartTitle =
    reporterRole === "user"
      ? "Report Advisor"
      : blockUser
        ? "Report & Block User"
        : "Report User";
  const counterpartRoleLabel = reporterRole === "user" ? "Advisor" : "User";

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedDescription = description.trim();
    if (trimmedDescription.length < 10) {
      setError(
        isOther
          ? "Please explain the issue (at least 10 characters) when selecting Other."
          : "Please describe what happened (at least 10 characters).",
      );
      return;
    }

    try {
      setSubmitting(true);
      const shouldBlock = reporterRole === "advisor" && blockUser;
      const res = await submitChatReport({
        conversation_id: conversationId,
        message_id: targetMessage?.message_id ?? null,
        report_category: category,
        report_description: trimmedDescription,
        evidence_note: evidenceNote.trim(),
        block_user: shouldBlock,
        roleHint: reporterRole,
      });

      const result = {
        reportId: res.report.report_id,
        blocked: Boolean(res.report.blocked_by_advisor ?? shouldBlock),
      };
      setSubmittedResult(result);
      onSubmitted?.(result);
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            "Unable to submit report right now. Please try again.",
        );
      } else {
        setError("Unable to submit report right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-report-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#DCE8DD] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E7EFE5] bg-[#FAFBF7] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600">
              {blockUser && reporterRole === "advisor" ? (
                <Ban size={18} />
              ) : (
                <Flag size={18} />
              )}
            </span>
            <div>
              <h2
                id="chat-report-modal-title"
                className="text-base font-semibold text-[#173B28]"
              >
                {counterpartTitle}
              </h2>
              <p className="text-xs text-[#6B7C70]">
                {counterpartRoleLabel}: {reportedLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B7C70] transition hover:bg-[#E7F1E3] hover:text-[#173B28]"
          >
            <X size={18} />
          </button>
        </div>

        {submittedResult ? (
          <div className="space-y-4 p-6">
            <div className="flex items-start gap-3 rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] p-4 text-[#173B28]">
              <CheckCircle2
                size={20}
                className="mt-0.5 shrink-0 text-[#176B3A]"
              />
              <div className="text-sm">
                <p className="font-semibold text-[#176B3A]">
                  {submittedResult.blocked
                    ? "User blocked & report sent to administrator"
                    : "Report submitted for administrator review"}
                </p>
                <p className="mt-1 text-xs text-[#43614E]">
                  Reference ID:{" "}
                  <span className="font-mono font-semibold">
                    {submittedResult.reportId}
                  </span>
                </p>
                <p className="mt-1.5 text-xs text-[#43614E]">
                  {submittedResult.blocked
                    ? "This user can no longer send messages in this conversation, and the incident now appears in the Admin Chat Reports dashboard."
                    : "Your conversation remains intact. An administrator will review this report safely and confidentially."}
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#176B3A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#12552E]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
            {targetMessage && (
              <div className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-3 text-xs">
                <p className="font-semibold uppercase tracking-wide text-[#55705D]">
                  Reported message
                </p>
                <p className="mt-1 line-clamp-3 text-[#173B28]">
                  {targetMessage.type === "audio"
                    ? "[Voice note]"
                    : targetMessage.text}
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="chat-report-category"
                className="block text-xs font-semibold uppercase tracking-wide text-[#55705D]"
              >
                Report category
              </label>
              <select
                id="chat-report-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as ChatReportCategory)
                }
                className="mt-1.5 w-full rounded-xl border border-[#C8DDC2] bg-white px-3.5 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:ring-2 focus:ring-[#2F8F4E]/20"
              >
                {CHAT_REPORT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="chat-report-description"
                className="block text-xs font-semibold uppercase tracking-wide text-[#55705D]"
              >
                {isOther ? "Please explain the issue *" : "Explanation / Details *"}
              </label>
              <textarea
                id="chat-report-description"
                rows={4}
                required
                minLength={10}
                maxLength={2000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isOther
                    ? "Please describe the issue clearly so administrators can review it..."
                    : "Describe what happened and how this behavior violated safety or platform guidelines..."
                }
                className="mt-1.5 w-full rounded-xl border border-[#C8DDC2] bg-white px-3.5 py-2.5 text-sm text-[#173B28] outline-none placeholder:text-[#8A968D] focus:border-[#2F8F4E] focus:ring-2 focus:ring-[#2F8F4E]/20"
              />
              <p className="mt-1 text-right text-[11px] text-[#6B7C70]">
                {description.trim().length}/2000
              </p>
            </div>

            <div>
              <label
                htmlFor="chat-report-evidence"
                className="block text-xs font-semibold uppercase tracking-wide text-[#55705D]"
              >
                Additional context / evidence (optional)
              </label>
              <input
                id="chat-report-evidence"
                type="text"
                maxLength={1000}
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                placeholder="Timestamps, sequence of events, or additional notes..."
                className="mt-1.5 w-full rounded-xl border border-[#C8DDC2] bg-white px-3.5 py-2 text-sm text-[#173B28] outline-none placeholder:text-[#8A968D] focus:border-[#2F8F4E] focus:ring-2 focus:ring-[#2F8F4E]/20"
              />
            </div>

            {reporterRole === "advisor" && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs text-[#173B28]">
                <input
                  type="checkbox"
                  checked={blockUser}
                  onChange={(e) => setBlockUser(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-red-600"
                />
                <span>
                  <span className="font-semibold text-red-700">
                    Block this user from messaging me
                  </span>
                  <span className="mt-0.5 block text-[#55705D]">
                    Stops further messages in this conversation and flags this
                    user in the Admin Chat Reports dashboard.
                  </span>
                </span>
              </label>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-[#DCE8DD] bg-white px-4 py-2 text-sm font-medium text-[#173B28] transition hover:bg-[#F3F7F1] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                {blockUser && reporterRole === "advisor" ? (
                  <Ban size={14} />
                ) : (
                  <Flag size={14} />
                )}
                <span>
                  {submitting
                    ? "Submitting..."
                    : blockUser && reporterRole === "advisor"
                      ? "Block & Report User"
                      : "Submit Report"}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
