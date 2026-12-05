import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Check,
  Copy,
  FileEdit,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import EmergencyDisclaimerBanner from "../../components/reports/EmergencyDisclaimerBanner";
import EvidenceAttachmentList from "../../components/reports/EvidenceAttachmentList";
import AnonymousReportCredentialsBox from "../../components/reports/AnonymousReportCredentialsBox";
import {
  VoiceMicButton,
  VoiceNoticeModal,
  VoicePreviewBar,
  VoiceRecorderActiveBar,
  VoiceStatusBanner,
  useVoiceComposer,
} from "../../components/voice/VoiceComposerControls";
import VoiceNotePlayer from "../../components/voice/VoiceNotePlayer";
import { uploadVoiceNote } from "../../api/voiceAudioApi";
import {
  addDraftChatMessage,
  deleteDraftAttachment,
  deleteDraftChatMessage,
  deleteReportDraft,
  fetchMyDrafts,
  saveReportDraft,
  submitDraftReport,
  submitFormReport,
  uploadDraftAttachment,
  type ReportDetail,
  type ReportDraft,
  type ReporterRole,
  type ScreeningAnswers,
} from "../../api/reportApi";
import { getSafelinkId } from "../../services/session";

type MethodTab = "form" | "chat" | "letter";

const ROLE_OPTIONS: Array<{ value: ReporterRole; labelKey: string }> = [
  { value: "survivor", labelKey: "report.roles.survivor" },
  { value: "witness", labelKey: "report.roles.witness" },
  { value: "on_behalf", labelKey: "report.roles.onBehalf" },
  { value: "other", labelKey: "report.roles.other" },
];

const ACCEPTED_EVIDENCE =
  "image/jpeg,image/png,image/webp,image/gif,audio/webm,audio/ogg,audio/mp4,audio/mpeg,audio/wav,video/mp4,video/webm,video/quicktime,application/pdf,.doc,.docx,.txt";

export default function ReportMethodPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const safelinkId = getSafelinkId();

  const navState = (location.state || {}) as {
    screeningAnswers?: ScreeningAnswers;
    screeningOutcome?: "potential_gbv" | "unclear";
    needsHumanReview?: boolean;
  };

  const [screeningAnswers, setScreeningAnswers] =
    useState<ScreeningAnswers | null>(navState.screeningAnswers ?? null);
  const [needsHumanReview, setNeedsHumanReview] = useState<boolean>(
    Boolean(navState.needsHumanReview),
  );

  const [activeMethod, setActiveMethod] = useState<MethodTab>("form");
  const [reporterRole, setReporterRole] = useState<ReporterRole>("survivor");
  const [reporterRoleOther, setReporterRoleOther] = useState("");

  // Structured Form state
  const [whatHappened, setWhatHappened] = useState("");
  const [where, setWhere] = useState("");
  const [whenText, setWhenText] = useState("");
  const [whenType, setWhenType] = useState<"exact" | "approximate">(
    "approximate",
  );
  const [whoInvolved, setWhoInvolved] = useState("");
  const [additionalDetails, setAdditionalDetails] = useState("");
  const [formFiles, setFormFiles] = useState<File[]>([]);

  // Drafts state (chat & letter)
  const [chatDraft, setChatDraft] = useState<ReportDraft | null>(null);
  const [letterDraft, setLetterDraft] = useState<ReportDraft | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [letterTitle, setLetterTitle] = useState("");
  const [letterBody, setLetterBody] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  // Review & submission state
  const [reviewing, setReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedReport, setSubmittedReport] = useState<ReportDetail | null>(
    null,
  );
  const [reportRecoveryCode, setReportRecoveryCode] = useState<string | undefined>(
    undefined,
  );
  const [isAnonymousReport, setIsAnonymousReport] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const chatComposerRef = useRef<HTMLTextAreaElement | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement | null>(null);
  const letterFileInputRef = useRef<HTMLInputElement | null>(null);
  const formFileInputRef = useRef<HTMLInputElement | null>(null);

  // Load existing private drafts on mount
  useEffect(() => {
    let cancelled = false;
    fetchMyDrafts()
      .then((drafts) => {
        if (cancelled) return;
        const foundChat = drafts.find((d) => d.method === "chat") ?? null;
        const foundLetter = drafts.find((d) => d.method === "letter") ?? null;
        setChatDraft(foundChat);
        setLetterDraft(foundLetter);

        if (foundLetter) {
          setLetterTitle(foundLetter.letter_title || "");
          setLetterBody(foundLetter.letter_body || "");
        }

        if (!screeningAnswers) {
          const fallbackScreening =
            foundChat?.screening || foundLetter?.screening;
          if (fallbackScreening) {
            setScreeningAnswers(fallbackScreening.answers);
            setNeedsHumanReview(fallbackScreening.outcome === "unclear");
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const ensureDraftExists = async (
    method: "chat" | "letter",
  ): Promise<ReportDraft> => {
    const existing = method === "chat" ? chatDraft : letterDraft;
    if (existing) return existing;

    const saved = await saveReportDraft(method, {
      reporter_role: reporterRole,
      reporter_role_other: reporterRoleOther,
      screening_answers: screeningAnswers ?? undefined,
      ...(method === "letter"
        ? { letter_title: letterTitle, letter_body: letterBody }
        : {}),
    });

    if (method === "chat") setChatDraft(saved);
    else setLetterDraft(saved);
    return saved;
  };

  // Autosave letter draft gently when typing
  useEffect(() => {
    if (activeMethod !== "letter" || !screeningAnswers || submittedReport) {
      return;
    }
    if (!letterTitle.trim() && !letterBody.trim()) {
      return;
    }

    const timer = window.setTimeout(() => {
      setSavingDraft(true);
      void saveReportDraft("letter", {
        reporter_role: reporterRole,
        reporter_role_other: reporterRoleOther,
        screening_answers: screeningAnswers,
        letter_title: letterTitle,
        letter_body: letterBody,
      })
        .then((saved) => setLetterDraft(saved))
        .catch(() => {})
        .finally(() => setSavingDraft(false));
    }, 800);

    return () => window.clearTimeout(timer);
  }, [
    activeMethod,
    letterTitle,
    letterBody,
    reporterRole,
    reporterRoleOther,
    screeningAnswers,
    submittedReport,
  ]);

  const voice = useVoiceComposer({
    ownerKey: `report-draft-${chatDraft?.draft_id || "pending"}`,
    role: "user",
    noticeIdentity: safelinkId || "survivor",
    onFocusTextComposer: () => {
      window.setTimeout(() => chatComposerRef.current?.focus(), 50);
    },
    onUpload: async ({ blob, mimeType, durationMs, signal }) => {
      const draft = await ensureDraftExists("chat");
      const data = await uploadVoiceNote({
        kind: "report_draft",
        conversationId: draft.draft_id,
        blob,
        mimeType,
        durationMs,
        sender: "user",
        auth: {},
        signal,
      });
      if (data?.draft) {
        setChatDraft(data.draft);
      }
    },
  });

  if (!screeningAnswers && !submittedReport) {
    return (
      <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
        <div className="mx-auto max-w-xl px-4 py-12">
          <div className="rounded-3xl border border-[#DCE8D9] bg-white p-7 text-center shadow-sm">
            <h1 className="text-xl font-bold text-[#173B28]">
              {t("report.methods.screeningRequiredTitle")}
            </h1>
            <p className="mt-2 text-sm text-[#607568]">
              {t("report.methods.screeningRequiredBody")}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate("/user/report/screen")}
                className="rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
              >
                {t("report.methods.startScreening")}
              </button>
              <button
                type="button"
                onClick={() => navigate("/user/report/urgent")}
                className="rounded-xl border border-red-200 bg-red-50 px-5 py-3 text-sm font-semibold text-red-800 hover:bg-red-100"
              >
                {t("report.entry.urgentAction")}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (submittedReport) {
    const handleCopy = async () => {
      try {
        await navigator.clipboard.writeText(submittedReport.reference_number);
        setCopiedRef(true);
        window.setTimeout(() => setCopiedRef(false), 2000);
      } catch {
        // ignore
      }
    };

    return (
      <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
        <div className="mx-auto max-w-2xl px-4 py-8 sm:px-7">
          <div className="rounded-3xl border border-[#BBD8C0] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
              <Check size={24} />
            </div>

            <h1 className="mt-4 text-2xl font-bold text-[#173B28]">
              {t("report.confirmation.title")}
            </h1>
            <p className="mt-2 text-sm leading-6 text-[#607568]">
              {t("report.confirmation.subtitle")}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#607568]">
                  {t("report.confirmation.referenceNumber")}
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-[#176B3A]">
                  {submittedReport.reference_number}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8D9] bg-white px-3.5 py-2 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
              >
                {copiedRef ? <Check size={14} /> : <Copy size={14} />}
                <span>
                  {copiedRef ? t("copied") : t("report.confirmation.copyRef")}
                </span>
              </button>
            </div>

            <AnonymousReportCredentialsBox
              referenceNumber={submittedReport.reference_number}
              recoveryCode={reportRecoveryCode}
            />

            <EmergencyDisclaimerBanner className="mt-5" />

            <div className="mt-6 flex flex-wrap gap-3">
              {isAnonymousReport ? (
                <button
                  type="button"
                  onClick={() => navigate("/retrieve-anonymous-report")}
                  className="rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
                >
                  Retrieve Anonymous Report
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/user/reports/${submittedReport.report_id}`)
                    }
                    className="rounded-xl bg-[#176B3A] px-5 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
                  >
                    {t("report.confirmation.viewReport")}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/user/reports")}
                    className="rounded-xl border border-[#DCE8D9] bg-white px-5 py-3 text-sm font-semibold text-[#173B28] hover:bg-[#F4F7F2]"
                  >
                    {t("report.myReports.title")}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => navigate("/user/dashboard")}
                className="rounded-xl border border-[#DCE8D9] bg-white px-5 py-3 text-sm font-semibold text-[#173B28] hover:bg-[#F4F7F2]"
              >
                {t("common.dashboard")}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const handleAddChatText = async () => {
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setError("");
    try {
      const draft = await ensureDraftExists("chat");
      const updated = await addDraftChatMessage(draft.draft_id, trimmed);
      setChatDraft(updated);
      setChatInput("");
    } catch {
      setError(t("report.errors.draftSaveFailed"));
    }
  };

  const handleRemoveChatMessage = async (messageId: string) => {
    if (!chatDraft) return;
    try {
      const updated = await deleteDraftChatMessage(
        chatDraft.draft_id,
        messageId,
      );
      setChatDraft(updated);
    } catch {
      setError(t("report.errors.draftSaveFailed"));
    }
  };

  const handleDraftUpload = async (method: "chat" | "letter", file: File) => {
    setUploadingAttachment(true);
    setError("");
    try {
      const draft = await ensureDraftExists(method);
      const updated = await uploadDraftAttachment(draft.draft_id, file);
      if (method === "chat") setChatDraft(updated);
      else setLetterDraft(updated);
    } catch {
      setError(t("report.errors.evidenceUploadFailed"));
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleDraftAttachmentRemove = async (
    method: "chat" | "letter",
    attachmentId: string,
  ) => {
    const draft = method === "chat" ? chatDraft : letterDraft;
    if (!draft) return;
    try {
      const updated = await deleteDraftAttachment(draft.draft_id, attachmentId);
      if (method === "chat") setChatDraft(updated);
      else setLetterDraft(updated);
    } catch {
      setError(t("report.errors.evidenceRemoveFailed"));
    }
  };

  const handleDeleteDraft = async (method: "chat" | "letter") => {
    const draft = method === "chat" ? chatDraft : letterDraft;
    if (!draft) return;
    try {
      await deleteReportDraft(draft.draft_id);
      if (method === "chat") {
        setChatDraft(null);
        setChatInput("");
      } else {
        setLetterDraft(null);
        setLetterTitle("");
        setLetterBody("");
      }
      setReviewing(false);
    } catch {
      setError(t("report.errors.draftDeleteFailed"));
    }
  };

  const handleEnterReview = () => {
    setError("");
    if (reporterRole === "other" && !reporterRoleOther.trim()) {
      setError(t("report.validation.specifyRole"));
      return;
    }
    if (activeMethod === "form" && !whatHappened.trim()) {
      setError(t("report.validation.whatHappened"));
      return;
    }
    if (
      activeMethod === "chat" &&
      (!chatDraft || chatDraft.chat_messages.length === 0)
    ) {
      setError(t("report.validation.chatEmpty"));
      return;
    }
    if (activeMethod === "letter" && !letterBody.trim()) {
      setError(t("report.validation.letterEmpty"));
      return;
    }
    setReviewing(true);
  };

  const handleConfirmSubmit = async () => {
    if (!screeningAnswers) return;
    setSubmitting(true);
    setError("");
    try {
      let result;
      if (activeMethod === "form") {
        result = await submitFormReport({
          screening_answers: screeningAnswers,
          reporter_role: reporterRole,
          reporter_role_other:
            reporterRole === "other" ? reporterRoleOther.trim() : undefined,
          what_happened: whatHappened.trim(),
          where: where.trim() || undefined,
          when_text: whenText.trim() || undefined,
          when_type: whenType,
          who_involved: whoInvolved.trim() || undefined,
          additional_details: additionalDetails.trim() || undefined,
          files: formFiles,
        });
      } else if (activeMethod === "chat") {
        const draft = await ensureDraftExists("chat");
        result = await submitDraftReport({
          method: "chat",
          draft_id: draft.draft_id,
          screening_answers: screeningAnswers,
          reporter_role: reporterRole,
          reporter_role_other:
            reporterRole === "other" ? reporterRoleOther.trim() : undefined,
        });
      } else {
        const draft = await saveReportDraft("letter", {
          reporter_role: reporterRole,
          reporter_role_other: reporterRoleOther,
          screening_answers: screeningAnswers,
          letter_title: letterTitle,
          letter_body: letterBody,
        });
        result = await submitDraftReport({
          method: "letter",
          draft_id: draft.draft_id,
          screening_answers: screeningAnswers,
          reporter_role: reporterRole,
          reporter_role_other:
            reporterRole === "other" ? reporterRoleOther.trim() : undefined,
          letter_title: letterTitle.trim() || undefined,
          letter_body: letterBody.trim(),
        });
      }
      setSubmittedReport(result.report);
      setReportRecoveryCode(result.report_recovery_code);
      setIsAnonymousReport(Boolean(result.is_anonymous_report));
    } catch {
      setError(t("report.errors.submitFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const roleSelectorBlock = (
    <div className="rounded-2xl border border-[#DCE8D9] bg-white p-5">
      <p className="text-sm font-semibold text-[#173B28]">
        {t("report.methods.roleLabel")}
      </p>
      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        {ROLE_OPTIONS.map((opt) => (
          <label
            key={opt.value}
            className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition ${
              reporterRole === opt.value
                ? "border-[#2F8F4E] bg-[#E7F1E3]/70 font-semibold text-[#173B28]"
                : "border-[#DCE8D9] bg-[#FAFBF7] text-[#173B28] hover:bg-[#F4F7F2]"
            }`}
          >
            <input
              type="radio"
              name="reporter-role"
              value={opt.value}
              checked={reporterRole === opt.value}
              onChange={() => setReporterRole(opt.value)}
              className="accent-[#176B3A]"
            />
            <span>{t(opt.labelKey)}</span>
          </label>
        ))}
      </div>

      {reporterRole === "other" && (
        <input
          type="text"
          value={reporterRoleOther}
          onChange={(e) => setReporterRoleOther(e.target.value)}
          placeholder={t("report.roles.otherPlaceholder")}
          className="mt-3 w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
        />
      )}
    </div>
  );

  const exifNotice = (
    <div className="flex items-start gap-2 rounded-xl border border-[#DCE8D9] bg-[#E7F1E3]/50 px-3.5 py-2.5 text-xs text-[#173B28]">
      <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[#2F8F4E]" />
      <span>{t("report.evidence.exifNotice")}</span>
    </div>
  );

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-4xl px-4 py-7 sm:px-7 sm:py-9">
        <button
          type="button"
          onClick={() => navigate("/user/report/screen")}
          className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-[#176B3A] hover:underline"
        >
          <ArrowLeft size={16} />
          <span>{t("back")}</span>
        </button>

        <header className="mb-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
            {t("report.methods.eyebrow")}
          </p>
          <h1 className="mt-2 text-2xl font-bold text-[#173B28] sm:text-3xl">
            {t("report.methods.title")}
          </h1>
          <p className="mt-2 text-sm text-[#607568]">
            {t("report.methods.subtitle")}
          </p>
          {needsHumanReview && (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
              {t("report.methods.humanReviewFlagNotice")}
            </p>
          )}
        </header>

        {/* Method Tabs */}
        {!reviewing && (
          <div className="mb-6 grid gap-2.5 sm:grid-cols-3">
            {(
              [
                {
                  id: "form",
                  titleKey: "report.methods.tabs.form",
                  descKey: "report.methods.tabs.formDesc",
                  icon: FileText,
                },
                {
                  id: "chat",
                  titleKey: "report.methods.tabs.chat",
                  descKey: "report.methods.tabs.chatDesc",
                  icon: MessageSquare,
                },
                {
                  id: "letter",
                  titleKey: "report.methods.tabs.letter",
                  descKey: "report.methods.tabs.letterDesc",
                  icon: FileEdit,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const selected = activeMethod === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveMethod(tab.id);
                    setError("");
                  }}
                  className={`flex flex-col items-start rounded-2xl border p-4 text-left transition ${
                    selected
                      ? "border-[#176B3A] bg-[#E7F1E3]/80 shadow-sm"
                      : "border-[#DCE8D9] bg-white hover:bg-[#F5F8F3]"
                  }`}
                >
                  <Icon
                    size={19}
                    className={selected ? "text-[#176B3A]" : "text-[#607568]"}
                  />
                  <span className="mt-2.5 text-sm font-bold text-[#173B28]">
                    {t(tab.titleKey)}
                  </span>
                  <span className="mt-1 text-xs text-[#607568]">
                    {t(tab.descKey)}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {/* REVIEW & CONFIRM SCREEN */}
        {reviewing ? (
          <section className="space-y-5 rounded-3xl border border-[#D5E5D1] bg-white p-6 shadow-sm sm:p-8">
            <h2 className="text-xl font-bold text-[#173B28]">
              {t("report.review.title")}
            </h2>
            <p className="text-sm text-[#607568]">
              {t("report.review.subtitle")}
            </p>

            <div className="space-y-4 rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase text-[#607568]">
                  {t("report.methods.roleLabel")}
                </p>
                <p className="mt-1 font-medium text-[#173B28]">
                  {reporterRole === "other"
                    ? reporterRoleOther
                    : t(
                        ROLE_OPTIONS.find((r) => r.value === reporterRole)
                          ?.labelKey || "report.roles.survivor",
                      )}
                </p>
              </div>

              {activeMethod === "form" && (
                <>
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      {t("report.form.whatHappened")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[#173B28]">
                      {whatHappened}
                    </p>
                  </div>
                  {where && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-[#607568]">
                        {t("report.form.where")}
                      </p>
                      <p className="mt-1 text-[#173B28]">{where}</p>
                    </div>
                  )}
                  {whenText && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-[#607568]">
                        {t("report.form.when")} ({t(`report.form.${whenType}`)})
                      </p>
                      <p className="mt-1 text-[#173B28]">{whenText}</p>
                    </div>
                  )}
                  {whoInvolved && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-[#607568]">
                        {t("report.form.whoInvolved")}
                      </p>
                      <p className="mt-1 text-[#173B28]">{whoInvolved}</p>
                    </div>
                  )}
                  {additionalDetails && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-[#607568]">
                        {t("report.form.additionalDetails")}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-[#173B28]">
                        {additionalDetails}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      {t("report.evidence.title")}
                    </p>
                    <p className="mt-1 text-[#173B28]">
                      {formFiles.length > 0
                        ? formFiles.map((f) => f.name).join(", ")
                        : t("report.evidence.noneAttached")}
                    </p>
                  </div>
                </>
              )}

              {activeMethod === "chat" && chatDraft && (
                <div>
                  <p className="text-xs font-semibold uppercase text-[#607568]">
                    {t("report.review.chatMessagesCount", {
                      count: chatDraft.chat_messages.length,
                    })}
                  </p>
                  <div className="mt-2 space-y-2">
                    {chatDraft.chat_messages.map((m) => (
                      <div
                        key={m.message_id}
                        className="rounded-xl border border-[#DCE8D9] bg-white px-3 py-2 text-sm"
                      >
                        {m.type === "audio"
                          ? t("voice.voiceNoteLabel")
                          : m.text}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeMethod === "letter" && (
                <>
                  {letterTitle && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-[#607568]">
                        {t("report.letter.titleLabel")}
                      </p>
                      <p className="mt-1 font-semibold text-[#173B28]">
                        {letterTitle}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs font-semibold uppercase text-[#607568]">
                      {t("report.letter.bodyLabel")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-[#173B28]">
                      {letterBody}
                    </p>
                  </div>
                </>
              )}
            </div>

            <EmergencyDisclaimerBanner />

            <div className="flex flex-wrap justify-between gap-3">
              <button
                type="button"
                onClick={() => setReviewing(false)}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-white px-5 py-3 text-sm font-semibold text-[#173B28] hover:bg-[#F4F7F2]"
              >
                <ArrowLeft size={16} />
                <span>{t("report.review.backToEdit")}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleConfirmSubmit()}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[#176B3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E] disabled:opacity-60"
              >
                {submitting && <Loader2 size={16} className="animate-spin" />}
                <span>
                  {submitting
                    ? t("report.review.submitting")
                    : t("report.review.confirmSubmit")}
                </span>
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            {roleSelectorBlock}

            {/* A. STRUCTURED FORM */}
            {activeMethod === "form" && (
              <div className="space-y-5 rounded-2xl border border-[#DCE8D9] bg-white p-5 sm:p-6">
                <div>
                  <label
                    htmlFor="form-what"
                    className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                  >
                    {t("report.form.whatHappened")} *
                  </label>
                  <textarea
                    id="form-what"
                    rows={5}
                    value={whatHappened}
                    onChange={(e) => setWhatHappened(e.target.value)}
                    placeholder={t("report.form.whatHappenedPlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-3 text-sm outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="form-where"
                      className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                    >
                      {t("report.form.where")}
                    </label>
                    <input
                      id="form-where"
                      type="text"
                      value={where}
                      onChange={(e) => setWhere(e.target.value)}
                      placeholder={t("report.form.wherePlaceholder")}
                      className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5 text-sm outline-none focus:border-[#2F8F4E] focus:bg-white"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="form-when"
                      className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                    >
                      {t("report.form.when")}
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="form-when"
                        type="text"
                        value={whenText}
                        onChange={(e) => setWhenText(e.target.value)}
                        placeholder={t("report.form.whenPlaceholder")}
                        className="min-w-0 flex-1 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5 text-sm outline-none focus:border-[#2F8F4E] focus:bg-white"
                      />
                      <select
                        value={whenType}
                        onChange={(e) =>
                          setWhenType(
                            e.target.value === "exact" ? "exact" : "approximate",
                          )
                        }
                        aria-label={t("report.form.whenPrecision")}
                        className="rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-2.5 py-2 text-xs font-medium text-[#173B28]"
                      >
                        <option value="approximate">
                          {t("report.form.approximate")}
                        </option>
                        <option value="exact">{t("report.form.exact")}</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="form-who"
                    className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                  >
                    {t("report.form.whoInvolved")}
                  </label>
                  <input
                    id="form-who"
                    type="text"
                    value={whoInvolved}
                    onChange={(e) => setWhoInvolved(e.target.value)}
                    placeholder={t("report.form.whoInvolvedPlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5 text-sm outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="form-additional"
                    className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                  >
                    {t("report.form.additionalDetails")}
                  </label>
                  <textarea
                    id="form-additional"
                    rows={3}
                    value={additionalDetails}
                    onChange={(e) => setAdditionalDetails(e.target.value)}
                    placeholder={t("report.form.additionalPlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-3 text-sm outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>

                {/* Optional Evidence */}
                <div className="space-y-3 border-t border-[#E5ECE2] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#173B28]">
                        {t("report.evidence.title")}
                      </p>
                      <p className="text-xs text-[#607568]">
                        {t("report.evidence.optionalHint")}
                      </p>
                    </div>
                    <input
                      ref={formFileInputRef}
                      type="file"
                      multiple
                      accept={ACCEPTED_EVIDENCE}
                      onChange={(e) => {
                        const selected = Array.from(e.target.files ?? []);
                        if (selected.length > 0) {
                          setFormFiles((prev) =>
                            [...prev, ...selected].slice(0, 10),
                          );
                        }
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => formFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                    >
                      <Paperclip size={14} />
                      <span>{t("report.evidence.addFiles")}</span>
                    </button>
                  </div>

                  {exifNotice}

                  {formFiles.length > 0 && (
                    <div className="space-y-2">
                      {formFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2 text-xs"
                        >
                          <span className="truncate font-medium text-[#173B28]">
                            {file.name} ({Math.round(file.size / 1024)} KB)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setFormFiles((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="inline-flex items-center gap-1 text-red-700 hover:underline"
                          >
                            <Trash2 size={13} />
                            <span>{t("report.evidence.remove")}</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleEnterReview}
                    className="rounded-xl bg-[#176B3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
                  >
                    {t("report.review.reviewButton")}
                  </button>
                </div>
              </div>
            )}

            {/* B. DIRECT CHAT REPORTING */}
            {activeMethod === "chat" && (
              <div className="space-y-4 rounded-2xl border border-[#DCE8D9] bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#173B28]">
                      {t("report.chatDraft.title")}
                    </h2>
                    <p className="text-xs text-[#607568]">
                      {t("report.chatDraft.privateNotice")}
                    </p>
                  </div>
                  {chatDraft && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteDraft("chat")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={13} />
                      <span>{t("report.drafts.deleteDraft")}</span>
                    </button>
                  )}
                </div>

                {/* Chat bubbles */}
                <div className="max-h-[340px] min-h-[180px] space-y-3 overflow-y-auto rounded-2xl border border-[#DCE8D9] bg-[#FAFBF7] p-4">
                  {!chatDraft || chatDraft.chat_messages.length === 0 ? (
                    <p className="py-12 text-center text-sm text-[#607568]">
                      {t("report.chatDraft.empty")}
                    </p>
                  ) : (
                    chatDraft.chat_messages.map((msg) => (
                      <div key={msg.message_id} className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#176B3A] px-4 py-2.5 text-white shadow-sm">
                          {msg.type === "audio" ? (
                            <VoiceNotePlayer
                              conversationKind="report_draft"
                              conversationId={chatDraft.draft_id}
                              messageId={msg.message_id}
                              durationMs={msg.audio?.duration_ms}
                              auth={{}}
                              tone="dark"
                            />
                          ) : (
                            <p className="whitespace-pre-wrap text-sm leading-6">
                              {msg.text}
                            </p>
                          )}
                          <div className="mt-1 flex items-center justify-end gap-3 text-[10px] text-white/75">
                            <span>
                              {new Date(msg.timestamp).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleRemoveChatMessage(msg.message_id)
                              }
                              className="underline hover:text-white"
                            >
                              {t("report.evidence.remove")}
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <VoiceStatusBanner
                  errorKey={voice.errorKey}
                  limitReached={voice.limitReached}
                  onDismissError={voice.clearError}
                />

                {voice.activeStatus === "recording" ? (
                  <VoiceRecorderActiveBar
                    elapsedMs={voice.elapsedMs}
                    onStop={voice.stopRecording}
                    onCancel={voice.discardRecording}
                  />
                ) : voice.activeStatus === "preview" ||
                  voice.activeStatus === "uploading" ? (
                  <VoicePreviewBar
                    previewUrl={voice.previewUrl}
                    durationMs={voice.recordedDurationMs || voice.elapsedMs}
                    uploading={voice.activeStatus === "uploading"}
                    uploadFailed={
                      voice.errorKey === "voice.errors.uploadFailed"
                    }
                    onSend={() => void voice.handleSend()}
                    onDiscard={voice.discardRecording}
                  />
                ) : (
                  <div className="flex items-end gap-2">
                    <VoiceMicButton
                      isSupported={voice.isSupported}
                      permissionDenied={voice.permissionDenied}
                      onClick={() => void voice.handleMicClick()}
                    />
                    <textarea
                      ref={chatComposerRef}
                      rows={2}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleAddChatText();
                        }
                      }}
                      placeholder={t("report.chatDraft.inputPlaceholder")}
                      className="min-h-[42px] flex-1 resize-none rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2.5 text-sm outline-none focus:border-[#2F8F4E] focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddChatText()}
                      disabled={!chatInput.trim()}
                      aria-label={t("report.chat.send")}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2F8F4E] text-white hover:bg-[#176B3A] disabled:opacity-50"
                    >
                      <Send size={17} />
                    </button>
                  </div>
                )}

                {/* Draft optional evidence */}
                <div className="space-y-3 border-t border-[#E5ECE2] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#173B28]">
                      {t("report.evidence.title")}
                    </p>
                    <input
                      ref={chatFileInputRef}
                      type="file"
                      accept={ACCEPTED_EVIDENCE}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleDraftUpload("chat", file);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingAttachment}
                      onClick={() => chatFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                    >
                      <Paperclip size={14} />
                      <span>
                        {uploadingAttachment
                          ? t("report.evidence.uploading")
                          : t("report.evidence.addFile")}
                      </span>
                    </button>
                  </div>
                  {exifNotice}
                  {chatDraft && (
                    <EvidenceAttachmentList
                      attachments={chatDraft.attachments}
                      scope="draft"
                      ownerRecordId={chatDraft.draft_id}
                      onRemove={(attId) =>
                        void handleDraftAttachmentRemove("chat", attId)
                      }
                    />
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleEnterReview}
                    className="rounded-xl bg-[#176B3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
                  >
                    {t("report.review.reviewButton")}
                  </button>
                </div>

                <VoiceNoticeModal
                  open={voice.noticeOpen}
                  onContinue={() => void voice.handleNoticeContinue()}
                  onUseText={voice.handleNoticeUseText}
                />
              </div>
            )}

            {/* C. WRITTEN LETTER OPTION */}
            {activeMethod === "letter" && (
              <div className="space-y-4 rounded-2xl border border-[#DCE8D9] bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#173B28]">
                      {t("report.letter.heading")}
                    </h2>
                    <p className="text-xs text-[#607568]">
                      {savingDraft
                        ? t("report.drafts.saving")
                        : t("report.drafts.privateAutosave")}
                    </p>
                  </div>
                  {letterDraft && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteDraft("letter")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={13} />
                      <span>{t("report.drafts.deleteDraft")}</span>
                    </button>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="letter-title"
                    className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                  >
                    {t("report.letter.titleLabel")}
                  </label>
                  <input
                    id="letter-title"
                    type="text"
                    value={letterTitle}
                    onChange={(e) => setLetterTitle(e.target.value)}
                    placeholder={t("report.letter.titlePlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-2.5 text-sm outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>

                <div>
                  <label
                    htmlFor="letter-body"
                    className="mb-1.5 block text-sm font-semibold text-[#173B28]"
                  >
                    {t("report.letter.bodyLabel")} *
                  </label>
                  <textarea
                    id="letter-body"
                    rows={10}
                    value={letterBody}
                    onChange={(e) => setLetterBody(e.target.value)}
                    placeholder={t("report.letter.bodyPlaceholder")}
                    className="w-full rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-4 py-3 text-sm leading-7 outline-none focus:border-[#2F8F4E] focus:bg-white"
                  />
                </div>

                {/* Draft optional evidence */}
                <div className="space-y-3 border-t border-[#E5ECE2] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#173B28]">
                      {t("report.evidence.title")}
                    </p>
                    <input
                      ref={letterFileInputRef}
                      type="file"
                      accept={ACCEPTED_EVIDENCE}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleDraftUpload("letter", file);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingAttachment}
                      onClick={() => letterFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                    >
                      <Paperclip size={14} />
                      <span>
                        {uploadingAttachment
                          ? t("report.evidence.uploading")
                          : t("report.evidence.addFile")}
                      </span>
                    </button>
                  </div>
                  {exifNotice}
                  {letterDraft && (
                    <EvidenceAttachmentList
                      attachments={letterDraft.attachments}
                      scope="draft"
                      ownerRecordId={letterDraft.draft_id}
                      onRemove={(attId) =>
                        void handleDraftAttachmentRemove("letter", attId)
                      }
                    />
                  )}
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={handleEnterReview}
                    className="rounded-xl bg-[#176B3A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#2F8F4E]"
                  >
                    {t("report.review.reviewButton")}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
