import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCheck, Loader2, Reply, Send, X } from "lucide-react";
import type { ReportMessage, ReportMessageKind } from "../../api/reportApi";
import {
  uploadVoiceNote,
  type VoiceAuthContext,
} from "../../api/voiceAudioApi";
import {
  VoiceMicButton,
  VoiceNoticeModal,
  VoicePreviewBar,
  VoiceRecorderActiveBar,
  VoiceStatusBanner,
  useVoiceComposer,
} from "../voice/VoiceComposerControls";
import VoiceNotePlayer from "../voice/VoiceNotePlayer";

interface ReportConversationThreadProps {
  reportId: string;
  actorRole: "user" | "reviewer";
  actorId: string;
  messages: ReportMessage[];
  disabled?: boolean;
  disabledReason?: string;
  onSendText: (payload: {
    text: string;
    message_kind: ReportMessageKind;
    reply_to?: string | null;
  }) => Promise<void>;
  onVoiceUploaded: () => Promise<void> | void;
}

export default function ReportConversationThread({
  reportId,
  actorRole,
  actorId,
  messages,
  disabled = false,
  disabledReason,
  onSendText,
  onVoiceUploaded,
}: ReportConversationThreadProps) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [messageKind, setMessageKind] = useState<ReportMessageKind>("message");
  const [replyTo, setReplyTo] = useState<ReportMessage | null>(null);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const voiceAuth: VoiceAuthContext = {};

  const voice = useVoiceComposer({
    ownerKey: `report-${reportId}-${actorRole}`,
    role: actorRole === "reviewer" ? "reviewer" : "user",
    noticeIdentity: actorId || reportId,
    onFocusTextComposer: () => {
      window.setTimeout(() => composerRef.current?.focus(), 50);
    },
    onUpload: async ({ blob, mimeType, durationMs, signal }) => {
      await uploadVoiceNote({
        kind: "report",
        conversationId: reportId,
        blob,
        mimeType,
        durationMs,
        sender: actorRole,
        auth: voiceAuth,
        replyTo: replyTo?.message_id ?? null,
        signal,
      });
      setReplyTo(null);
      await onVoiceUploaded();
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || disabled) return;

    setSending(true);
    setError("");
    try {
      await onSendText({
        text: trimmed,
        message_kind: actorRole === "reviewer" ? messageKind : "message",
        reply_to: replyTo?.message_id ?? null,
      });
      setText("");
      setReplyTo(null);
      if (actorRole === "reviewer") {
        setMessageKind("message");
      }
    } catch {
      setError(t("report.errors.sendMessageFailed"));
    } finally {
      setSending(false);
    }
  };

  const kindBadgeLabel = (kind?: ReportMessageKind) => {
    if (!kind || kind === "message") return null;
    if (kind === "clarification_request") {
      return t("report.messageKinds.clarificationRequest");
    }
    if (kind === "guidance") {
      return t("report.messageKinds.guidance");
    }
    if (kind === "next_action") {
      return t("report.messageKinds.nextAction");
    }
    return null;
  };

  const findReplyTarget = (replyId?: string | null) => {
    if (!replyId) return null;
    return messages.find((m) => m.message_id === replyId) ?? null;
  };

  const isVoiceRecording = voice.activeStatus === "recording";
  const isVoicePreview =
    voice.activeStatus === "preview" || voice.activeStatus === "uploading";

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-[#DCE8D9] bg-white">
      {/* Messages stream */}
      <div className="max-h-[460px] min-h-[260px] space-y-3 overflow-y-auto bg-[#FAFBF7] p-4 sm:p-5">
        {messages.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-center text-sm text-[#607568]">
            {t("report.chat.emptyThread")}
          </div>
        ) : (
          messages.map((msg) => {
            const isOwn = msg.sender === actorRole;
            const replyTarget = findReplyTarget(msg.reply_to);
            const badge = kindBadgeLabel(msg.message_kind);

            return (
              <div
                key={msg.message_id}
                className={`flex ${isOwn ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`group relative max-w-[85%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[75%] ${
                    isOwn
                      ? "rounded-br-sm bg-[#176B3A] text-white"
                      : "rounded-bl-sm border border-[#DCE8D9] bg-white text-[#173B28]"
                  }`}
                >
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-semibold ${
                        isOwn ? "text-[#D5ECD9]" : "text-[#2F8F4E]"
                      }`}
                    >
                      {msg.sender === "reviewer"
                        ? t("report.chat.reviewerLabel")
                        : t("report.chat.reporterLabel")}
                    </span>

                    {badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isOwn
                            ? "bg-white/20 text-white"
                            : "bg-[#E7F1E3] text-[#176B3A]"
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </div>

                  {replyTarget && (
                    <div
                      className={`mb-2 rounded-lg border-l-2 px-2.5 py-1 text-xs ${
                        isOwn
                          ? "border-white/60 bg-white/10 text-white/90"
                          : "border-[#2F8F4E] bg-[#F4F7F2] text-[#5B6F62]"
                      }`}
                    >
                      {replyTarget.type === "audio"
                        ? t("voice.voiceNoteLabel")
                        : replyTarget.text}
                    </div>
                  )}

                  {msg.type === "audio" ? (
                    <VoiceNotePlayer
                      conversationKind="report"
                      conversationId={reportId}
                      messageId={msg.message_id}
                      durationMs={msg.audio?.duration_ms}
                      auth={voiceAuth}
                      tone={isOwn ? "dark" : "light"}
                    />
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm leading-6">
                      {msg.text}
                    </p>
                  )}

                  <div
                    className={`mt-1.5 flex items-center justify-end gap-2 text-[10px] ${
                      isOwn ? "text-white/75" : "text-[#7B8F82]"
                    }`}
                  >
                    <span>
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {isOwn && msg.seen_at && <CheckCheck size={12} />}
                    {!disabled && (
                      <button
                        type="button"
                        onClick={() => setReplyTo(msg)}
                        aria-label={t("report.chat.reply")}
                        className="opacity-70 transition hover:opacity-100"
                      >
                        <Reply size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="border-t border-[#DCE8D9] bg-white p-3.5 sm:p-4">
        {disabled ? (
          <p className="text-center text-xs text-[#607568]">
            {disabledReason || t("report.chat.closedNotice")}
          </p>
        ) : (
          <>
            <VoiceStatusBanner
              errorKey={voice.errorKey}
              limitReached={voice.limitReached}
              onDismissError={voice.clearError}
            />

            {error && (
              <div
                role="alert"
                className="mb-2 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError("")}
                  className="text-red-600"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {replyTo && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 text-xs text-[#173B28]">
                <span className="truncate">
                  {t("report.chat.replyingTo")}:{" "}
                  {replyTo.type === "audio"
                    ? t("voice.voiceNoteLabel")
                    : replyTo.text}
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  aria-label={t("common.cancel")}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {actorRole === "reviewer" && !isVoiceRecording && !isVoicePreview && (
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {(
                  [
                    ["message", "report.messageKinds.message"],
                    [
                      "clarification_request",
                      "report.messageKinds.clarificationRequest",
                    ],
                    ["guidance", "report.messageKinds.guidance"],
                    ["next_action", "report.messageKinds.nextAction"],
                  ] as const
                ).map(([kind, labelKey]) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setMessageKind(kind)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      messageKind === kind
                        ? "bg-[#176B3A] text-white"
                        : "border border-[#DCE8D9] bg-[#FAFBF7] text-[#55705D] hover:bg-[#E7F1E3]"
                    }`}
                  >
                    {t(labelKey)}
                  </button>
                ))}
              </div>
            )}

            {isVoiceRecording ? (
              <VoiceRecorderActiveBar
                elapsedMs={voice.elapsedMs}
                onStop={voice.stopRecording}
                onCancel={voice.discardRecording}
              />
            ) : isVoicePreview ? (
              <VoicePreviewBar
                previewUrl={voice.previewUrl}
                durationMs={voice.recordedDurationMs || voice.elapsedMs}
                uploading={voice.activeStatus === "uploading"}
                uploadFailed={voice.errorKey === "voice.errors.uploadFailed"}
                onSend={() => void voice.handleSend()}
                onDiscard={voice.discardRecording}
              />
            ) : (
              <form onSubmit={handleSubmit} className="flex items-end gap-2">
                <VoiceMicButton
                  isSupported={voice.isSupported}
                  permissionDenied={voice.permissionDenied}
                  disabled={sending}
                  onClick={() => void voice.handleMicClick()}
                />

                <textarea
                  ref={composerRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSubmit();
                    }
                  }}
                  rows={2}
                  placeholder={t("report.chat.inputPlaceholder")}
                  className="min-h-[42px] flex-1 resize-none rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] outline-none transition placeholder:text-[#8A9A90] focus:border-[#2F8F4E] focus:bg-white"
                />

                <button
                  type="submit"
                  disabled={!text.trim() || sending}
                  aria-label={t("report.chat.send")}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2F8F4E] text-white transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Send size={17} />
                  )}
                </button>
              </form>
            )}
          </>
        )}
      </div>

      <VoiceNoticeModal
        open={voice.noticeOpen}
        onContinue={() => void voice.handleNoticeContinue()}
        onUseText={voice.handleNoticeUseText}
      />
    </div>
  );
}
