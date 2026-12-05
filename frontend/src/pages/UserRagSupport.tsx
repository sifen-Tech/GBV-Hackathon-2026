import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Heart,
  HelpCircle,
  History,
  Info,
  Languages,
  Lock,
  MessageCircle,
  Plus,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import type { Language } from "../types/session";
import { getSafelinkId } from "../services/session";
import QuickExit from "../components/QuickExit";
import {
  VoiceMicButton,
  VoiceNoticeModal,
  VoicePreviewBar,
  VoiceRecorderActiveBar,
  VoiceStatusBanner,
  useVoiceComposer,
} from "../components/voice/VoiceComposerControls";
import {
  connectToAdvisorWithConsent,
  createNewRagConversation,
  deleteRagConversation,
  deleteRagMessage,
  fetchCurrentRagConversation,
  fetchRagCapabilities,
  fetchRagConversationById,
  fetchRagConversations,
  sendRagMessage,
  transcribeRagVoiceNote,
  type AdvisorAvailabilityInfo,
  type LanguageVoiceCapability,
  type RagAdvisorRecommendation,
  type RagAdvisorType,
  type RagConversationData,
  type RagConversationSummary,
  type RagMessageItem,
} from "../api/ragApi";

const ADVISOR_ICONS: Record<RagAdvisorType, typeof Heart> = {
  legal: Scale,
  psychological: MessageCircle,
  medical: Heart,
};

function findMatchingBrowserVoice(
  voices: SpeechSynthesisVoice[],
  lang: Language,
): SpeechSynthesisVoice | null {
  const prefix =
    lang === "am" ? "am" : lang === "om" ? "om" : lang === "ti" ? "ti" : "en";
  return (
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ?? null
  );
}

export default function UserRagSupport() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { language, setLanguage } = useLanguage();

  const [sessionId] = useState(() => getSafelinkId());
  const [conversation, setConversation] = useState<RagConversationData | null>(
    null,
  );
  const [messages, setMessages] = useState<RagMessageItem[]>([]);
  const [selectedLang, setSelectedLang] = useState<Language | "auto">(language);
  const [autoDetect, setAutoDetect] = useState(true);

  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Capabilities & TTS state
  const [capabilities, setCapabilities] = useState<LanguageVoiceCapability[]>([]);
  const [availabilityMap, setAvailabilityMap] = useState<
    Record<RagAdvisorType, AdvisorAvailabilityInfo> | null
  >(null);
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null,
  );

  // Voice transcription review state
  const [transcribing, setTranscribing] = useState(false);
  const [pendingTranscript, setPendingTranscript] = useState<{
    original: string;
    edited: string;
    note: string;
    detectedLanguage: Language | null;
  } | null>(null);

  // Latest recommendation state
  const [recommendations, setRecommendations] = useState<
    RagAdvisorRecommendation[]
  >([]);
  const [allAdvisors, setAllAdvisors] = useState<RagAdvisorRecommendation[]>([]);
  const [showAllAdvisors, setShowAllAdvisors] = useState(false);
  const [recommendationHeader, setRecommendationHeader] = useState("");
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>(
    {},
  );

  // Step 4: Consent modal state
  const [consentTarget, setConsentTarget] =
    useState<RagAdvisorRecommendation | null>(null);
  const [consentScope, setConsentScope] = useState<
    "none" | "summary" | "selected_messages"
  >("summary");
  const [consentSummary, setConsentSummary] = useState("");
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentError, setConsentError] = useState("");
  const [connectingAdvisor, setConnectingAdvisor] = useState(false);

  // Conversation history & user-controlled deletion state
  const [conversationHistory, setConversationHistory] = useState<
    RagConversationSummary[]
  >([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteMessageTarget, setDeleteMessageTarget] =
    useState<RagMessageItem | null>(null);
  const [deleteConvoTargetId, setDeleteConvoTargetId] = useState<string | null>(
    null,
  );
  const [deletingItem, setDeletingItem] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const activeResponseLanguage: Language =
    selectedLang === "auto" ? language : selectedLang;

  // Load voices for honest TTS support check
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const syncVoices = () => {
      setBrowserVoices(window.speechSynthesis.getVoices());
    };
    syncVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", syncVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  // Load initial conversation + capabilities
  useEffect(() => {
    if (!sessionId) {
      navigate("/login");
      return;
    }

    let mounted = true;
    const loadInitial = async () => {
      setLoading(true);
      try {
        const [capsRes, convoRes, historyRes] = await Promise.all([
          fetchRagCapabilities(),
          fetchCurrentRagConversation(sessionId),
          fetchRagConversations(sessionId).catch(() => []),
        ]);
        if (!mounted) return;

        setCapabilities(capsRes.languages || []);
        setConversationHistory(historyRes);
        setAvailabilityMap(
          convoRes.advisor_availability || capsRes.advisor_availability,
        );

        if (convoRes.conversation) {
          setConversation(convoRes.conversation);
          setMessages(convoRes.conversation.messages || []);

          // Restore latest recommendations from last assistant turn
          const lastAssistant = [...(convoRes.conversation.messages || [])]
            .reverse()
            .find((m) => m.sender === "assistant");
          if (lastAssistant && lastAssistant.recommendations?.length > 0) {
            const avail =
              convoRes.advisor_availability || capsRes.advisor_availability;
            const restored: RagAdvisorRecommendation[] =
              lastAssistant.recommendations.map((r) => ({
                advisor_type: r.advisor_type,
                advisor_title: t(`rag.categories.${r.advisor_type}`),
                category: r.advisor_type,
                confidence: r.confidence,
                reason: r.reason,
                matched_needs: r.matched_needs || [],
                availability: avail[r.advisor_type],
              }));
            setRecommendations(restored);
          }
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load AI support workspace.",
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadInitial();
    return () => {
      mounted = false;
    };
  }, [sessionId, navigate, t]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, recommendations.length]);

  const voice = useVoiceComposer({
    ownerKey: conversation?.rag_conversation_id || `rag-${sessionId}`,
    role: "user",
    noticeIdentity: sessionId,
    onFocusTextComposer: () => {
      window.setTimeout(() => inputRef.current?.focus(), 50);
    },
    onUpload: async ({ blob, mimeType, signal }) => {
      setTranscribing(true);
      setError("");
      try {
        const res = await transcribeRagVoiceNote({
          sessionId,
          blob,
          mimeType,
          preferredLanguage: selectedLang,
          signal,
        });

        setPendingTranscript({
          original: res.transcript || "",
          edited: res.transcript || "",
          note: res.message,
          detectedLanguage: res.detectedLanguage,
        });
      } finally {
        setTranscribing(false);
      }
    },
  });

  const activeCapability = useMemo(
    () =>
      capabilities.find((c) => c.language === activeResponseLanguage) ?? null,
    [capabilities, activeResponseLanguage],
  );

  const fallbackAllAdvisors = useMemo<RagAdvisorRecommendation[]>(() => {
    if (allAdvisors.length === 3) return allAdvisors;
    if (!availabilityMap) return [];
    return (["legal", "psychological", "medical"] as RagAdvisorType[]).map(
      (type) => ({
        advisor_type: type,
        advisor_title: t(`rag.categories.${type}`),
        category: type,
        confidence: 0,
        reason: t(
          type === "legal"
            ? "conversation.advisor.legalDescription"
            : type === "psychological"
              ? "conversation.advisor.psychologicalDescription"
              : "conversation.advisor.medicalDescription",
        ),
        matched_needs: [],
        availability: availabilityMap[type],
      }),
    );
  }, [allAdvisors, availabilityMap, t]);

  const handleLanguageSelect = (val: Language | "auto") => {
    setSelectedLang(val);
    if (val === "auto") {
      setAutoDetect(true);
    } else {
      setAutoDetect(false);
      setLanguage(val);
    }
  };

  const handleSend = async (
    overrideText?: string,
    mode: "text" | "voice" = "text",
    originalTranscript?: string | null,
  ) => {
    const text = (overrideText ?? inputText).trim();
    if (!text || sending) return;

    setSending(true);
    setError("");
    try {
      const res = await sendRagMessage({
        sessionId,
        ragConversationId: conversation?.rag_conversation_id,
        message: text,
        preferredLanguage: selectedLang,
        autoDetectLanguage: autoDetect,
        inputMode: mode,
        originalTranscript: originalTranscript ?? null,
      });

      setConversation((prev) => ({
        rag_conversation_id: res.rag_conversation_id,
        session_id: sessionId,
        preferred_language: res.response_language,
        auto_detect_language: autoDetect,
        messages: prev
          ? [...prev.messages, res.user_message, res.assistant_message]
          : [res.user_message, res.assistant_message],
        handoffs: prev?.handoffs ?? [],
      }));

      setMessages((prev) => [
        ...prev,
        res.user_message,
        res.assistant_message,
      ]);
      setRecommendations(res.recommendations || []);
      setAllAdvisors(res.all_advisors || []);
      setRecommendationHeader(res.recommendation_header || "");
      setShowAllAdvisors(
        Boolean(
          res.uncertain &&
            res.recommendations.length === 0 &&
            res.insufficient_documentation,
        ),
      );

      if (selectedLang === "auto" && res.response_language) {
        setLanguage(res.response_language);
      }

      if (!overrideText) {
        setInputText("");
      }
      setPendingTranscript(null);
      void fetchRagConversations(sessionId)
        .then(setConversationHistory)
        .catch(() => {});
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to get a response right now. Please try again.",
      );
    } finally {
      setSending(false);
    }
  };

  const handleNewConversation = async () => {
    try {
      setError("");
      const created = await createNewRagConversation({
        sessionId,
        preferredLanguage: activeResponseLanguage,
        autoDetectLanguage: autoDetect,
      });
      setConversation(created);
      setMessages([]);
      setRecommendations([]);
      setAllAdvisors([]);
      setShowAllAdvisors(false);
      setPendingTranscript(null);
      void fetchRagConversations(sessionId)
        .then(setConversationHistory)
        .catch(() => {});
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to start a new conversation.",
      );
    }
  };

  const restoreRecommendationsFromMessages = (
    msgs: RagMessageItem[],
    avail: Record<RagAdvisorType, AdvisorAvailabilityInfo> | null,
  ) => {
    const lastAssistant = [...msgs]
      .reverse()
      .find((m) => m.sender === "assistant");
    if (lastAssistant && lastAssistant.recommendations?.length > 0 && avail) {
      setRecommendations(
        lastAssistant.recommendations.map((r) => ({
          advisor_type: r.advisor_type,
          advisor_title: t(`rag.categories.${r.advisor_type}`),
          category: r.advisor_type,
          confidence: r.confidence,
          reason: r.reason,
          matched_needs: r.matched_needs || [],
          availability: avail[r.advisor_type],
        })),
      );
    } else {
      setRecommendations([]);
    }
    setShowAllAdvisors(false);
  };

  const handleSelectConversation = async (ragConvoId: string) => {
    try {
      setError("");
      const loaded = await fetchRagConversationById(ragConvoId, sessionId);
      setConversation(loaded);
      const msgs = loaded.messages || [];
      setMessages(msgs);
      restoreRecommendationsFromMessages(msgs, availabilityMap);
      setHistoryOpen(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open selected conversation.",
      );
    }
  };

  const handleConfirmDeleteMessage = async () => {
    if (!conversation || !deleteMessageTarget || deletingItem) return;
    try {
      setDeletingItem(true);
      setError("");
      const updated = await deleteRagMessage(
        conversation.rag_conversation_id,
        deleteMessageTarget.message_id,
        sessionId,
      );
      const nextMsgs = updated.messages || [];
      setConversation(updated);
      setMessages(nextMsgs);
      setDeleteMessageTarget(null);
      void fetchRagConversations(sessionId)
        .then(setConversationHistory)
        .catch(() => {});
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete message.",
      );
    } finally {
      setDeletingItem(false);
    }
  };

  const handleConfirmDeleteConversation = async () => {
    if (!deleteConvoTargetId || deletingItem) return;
    try {
      setDeletingItem(true);
      setError("");
      await deleteRagConversation(deleteConvoTargetId, sessionId);
      const remaining = conversationHistory.filter(
        (c) => c.rag_conversation_id !== deleteConvoTargetId,
      );
      setConversationHistory(remaining);

      if (conversation?.rag_conversation_id === deleteConvoTargetId) {
        setConversation(null);
        setMessages([]);
        setRecommendations([]);
        setAllAdvisors([]);
        setShowAllAdvisors(false);
      }
      setDeleteConvoTargetId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete conversation.",
      );
    } finally {
      setDeletingItem(false);
    }
  };

  const handleSpeak = (msg: RagMessageItem) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingMessageId === msg.message_id) {
      window.speechSynthesis.cancel();
      setSpeakingMessageId(null);
      return;
    }

    const lang = msg.response_language || activeResponseLanguage;
    const matchedVoice = findMatchingBrowserVoice(browserVoices, lang);
    if (!matchedVoice) {
      return;
    }

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(msg.text);
    utter.voice = matchedVoice;
    utter.lang = matchedVoice.lang;
    utter.onend = () => setSpeakingMessageId(null);
    utter.onerror = () => setSpeakingMessageId(null);
    setSpeakingMessageId(msg.message_id);
    window.speechSynthesis.speak(utter);
  };

  const openConsentModal = (advisor: RagAdvisorRecommendation) => {
    const userMsgs = messages.filter((m) => m.sender === "user");
    const defaultSummary = userMsgs
      .slice(-3)
      .map((m) => m.text)
      .join("\n");

    setConsentTarget(advisor);
    setConsentScope(defaultSummary ? "summary" : "none");
    setConsentSummary(defaultSummary);
    setSelectedMsgIds(userMsgs.slice(-2).map((m) => m.message_id));
    setConsentChecked(false);
    setConsentError("");
  };

  const handleConfirmConnect = async () => {
    if (!consentTarget) return;
    if (!consentChecked) {
      setConsentError(t("rag.consentModal.errorMissingConsent"));
      return;
    }

    let ragId = conversation?.rag_conversation_id;
    if (!ragId) {
      const created = await createNewRagConversation({
        sessionId,
        preferredLanguage: activeResponseLanguage,
        autoDetectLanguage: autoDetect,
      });
      setConversation(created);
      ragId = created.rag_conversation_id;
    }

    setConnectingAdvisor(true);
    setConsentError("");
    try {
      await connectToAdvisorWithConsent({
        sessionId,
        ragConversationId: ragId,
        advisorType: consentTarget.advisor_type,
        consentGiven: true,
        consentScope,
        sharedSummary: consentScope !== "none" ? consentSummary : "",
        selectedMessageIds:
          consentScope === "selected_messages" ? selectedMsgIds : [],
        preferredLanguage: activeResponseLanguage,
      });

      localStorage.setItem(
        "safelink_selected_advisor",
        consentTarget.advisor_type,
      );
      localStorage.setItem(
        `safelink_selected_advisor_${sessionId}`,
        consentTarget.advisor_type,
      );
      setConsentTarget(null);
      navigate("/user/dashboard/chat");
    } catch (err) {
      setConsentError(
        err instanceof Error
          ? err.message
          : "Unable to connect with this advisor right now.",
      );
    } finally {
      setConnectingAdvisor(false);
    }
  };

  const lastAssistantMessage = useMemo(
    () => [...messages].reverse().find((m) => m.sender === "assistant") ?? null,
    [messages],
  );

  const displayedAdvisors = showAllAdvisors
    ? fallbackAllAdvisors
    : recommendations.length > 0
      ? recommendations
      : lastAssistantMessage?.insufficient_documentation
        ? fallbackAllAdvisors
        : [];

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAFBF7] text-[#173B28]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#E7F1E3] border-t-[#2F8F4E]" />
          <p className="mt-4 text-sm text-[#176B3A]">{t("common.loading")}</p>
        </div>
        {/* Delete Message Confirmation Modal */}
      {deleteMessageTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE8DD] bg-white p-6 shadow-2xl">
            <h2 className="text-base font-bold text-[#173B28]">
              {t("rag.deleteMessageModal.title", {
                defaultValue: "Delete this message?",
              })}
            </h2>
            <p className="mt-2 text-xs leading-5 text-[#5C7764]">
              {t("rag.deleteMessageModal.body", {
                defaultValue:
                  "This message will be permanently deleted from SafePath. This action cannot be undone.",
              })}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteMessageTarget(null)}
                className="rounded-xl border border-[#DCE8DD] px-4 py-2 text-xs font-semibold text-[#5C7764] hover:bg-[#FAFBF7]"
              >
                {t("conversation.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteMessage()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingItem
                  ? t("rag.deleting", { defaultValue: "Deleting..." })
                  : t("conversation.delete", { defaultValue: "Delete" })}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Entire Conversation Confirmation Modal */}
      {deleteConvoTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE8DD] bg-white p-6 shadow-2xl">
            <h2 className="text-base font-bold text-[#173B28]">
              {t("rag.deleteConversationModal.title", {
                defaultValue: "Permanently delete this conversation?",
              })}
            </h2>
            <p className="mt-2 text-xs leading-5 text-[#5C7764]">
              {t("rag.deleteConversationModal.body", {
                defaultValue:
                  "This will permanently delete the entire conversation, all messages, and associated summaries from SafePath. This action cannot be undone. Note: deleting SafePath data does not delete prompts already processed by Addis AI.",
              })}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteConvoTargetId(null)}
                className="rounded-xl border border-[#DCE8DD] px-4 py-2 text-xs font-semibold text-[#5C7764] hover:bg-[#FAFBF7]"
              >
                {t("conversation.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteConversation()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingItem
                  ? t("rag.deleting", { defaultValue: "Deleting..." })
                  : t("rag.deleteConversationConfirm", {
                      defaultValue: "Delete permanently",
                    })}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col bg-[#FAFBF7] text-[#173B28]">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#DCE8DD] bg-white/95 px-4 py-3.5 backdrop-blur sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
              <Bot size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
                {t("rag.eyebrow")}
              </p>
              <h1 className="truncate text-base font-bold text-[#173B28] sm:text-lg">
                {t("rag.title")}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Selection */}
            <div className="flex items-center gap-1.5 rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] px-2.5 py-1.5">
              <Languages size={15} className="text-[#2F8F4E]" />
              <select
                aria-label={t("rag.preferredLanguageLabel")}
                value={selectedLang}
                onChange={(e) =>
                  handleLanguageSelect(e.target.value as Language | "auto")
                }
                className="bg-transparent text-xs font-semibold text-[#173B28] outline-none"
              >
                <option value="auto">{t("rag.autoDetect")}</option>
                <option value="en">{t("language.en")}</option>
                <option value="am">{t("language.am")}</option>
                <option value="om">{t("language.om")}</option>
                <option value="ti">{t("language.ti")}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#173B28] transition hover:bg-[#E7F1E3]"
            >
              <History size={14} className="text-[#2F8F4E]" />
              <span>
                {t("rag.historyButton", { defaultValue: "History" })} (
                {conversationHistory.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleNewConversation()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
            >
              <Plus size={14} />
              <span>{t("rag.newConversation")}</span>
            </button>

            {conversation && (
              <button
                type="button"
                onClick={() =>
                  setDeleteConvoTargetId(conversation.rag_conversation_id)
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
              >
                <Trash2 size={14} />
                <span>
                  {t("rag.deleteConversation", {
                    defaultValue: "Delete conversation",
                  })}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate("/user/dashboard/chat")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#173B28] transition hover:bg-[#E7F1E3]"
            >
              <MessageCircle size={14} className="text-[#2F8F4E]" />
              <span>{t("common.advisorChat")}</span>
            </button>

            <QuickExit />
          </div>
        </div>

        {/* AI Transparency & Encryption Notice */}
        <div className="mx-auto mt-2.5 flex max-w-5xl items-center gap-2 rounded-xl bg-[#E7F1E3]/70 px-3 py-2 text-xs text-[#173B28]">
          <Sparkles size={14} className="shrink-0 text-[#2F8F4E]" />
          <span>{t("rag.disclaimerBanner")}</span>
        </div>
      </header>

      {/* Main Chat + Recommendations */}
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 sm:px-6">
        {historyOpen && (
          <section className="mb-5 rounded-2xl border border-[#DCE8DD] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EEF4EB]">
              <h2 className="text-sm font-bold text-[#173B28]">
                {t("rag.historyTitle", {
                  defaultValue: "Encrypted Conversation History",
                })}
              </h2>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded-lg p-1 text-[#718575] hover:bg-[#E7F1E3]"
              >
                <X size={16} />
              </button>
            </div>

            {conversationHistory.length === 0 ? (
              <p className="py-4 text-xs text-[#5C7764]">
                {t("rag.historyEmpty", {
                  defaultValue: "No saved AI support conversations yet.",
                })}
              </p>
            ) : (
              <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                {conversationHistory.map((item) => {
                  const isActive =
                    conversation?.rag_conversation_id ===
                    item.rag_conversation_id;
                  return (
                    <div
                      key={item.rag_conversation_id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition ${
                        isActive
                          ? "border-[#2F8F4E] bg-[#E7F1E3]/60"
                          : "border-[#DCE8DD] bg-[#FAFBF7] hover:bg-[#E7F1E3]/30"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void handleSelectConversation(item.rag_conversation_id)
                        }
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-semibold text-[#173B28]">
                          {item.preview ||
                            t("rag.untitledConversation", {
                              defaultValue: "New private support topic",
                            })}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#718575]">
                          {item.message_count}{" "}
                          {t("rag.messagesCountLabel", {
                            defaultValue: "messages",
                          })}{" "}
                          · {new Date(item.updatedAt).toLocaleDateString()}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setDeleteConvoTargetId(item.rag_conversation_id)
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50"
                        aria-label={t("rag.deleteConversation", {
                          defaultValue: "Delete conversation",
                        })}
                      >
                        <Trash2 size={12} />
                        <span>
                          {t("conversation.delete", { defaultValue: "Delete" })}
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
          >
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              <X size={15} />
            </button>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 space-y-4">
          {messages.length === 0 ? (
            <section className="rounded-3xl border border-[#DCE8DD] bg-white p-6 sm:p-8">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#2F8F4E]">
                  <Lock size={22} />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-[#173B28]">
                    {t("rag.emptyStateTitle")}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#5C7764]">
                    {t("rag.emptyStateBody")}
                  </p>
                </div>
              </div>

              {activeCapability && (
                <div className="mt-5 flex items-start gap-2 rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] px-3.5 py-2.5 text-xs text-[#5C7764]">
                  <Info size={15} className="mt-0.5 shrink-0 text-[#2F8F4E]" />
                  <span>
                    {t("rag.voiceCapabilityNote", {
                      language: activeCapability.label,
                      note: activeCapability.stt_note,
                    })}
                  </span>
                </div>
              )}
            </section>
          ) : (
            messages.map((msg) => {
              const isUser = msg.sender === "user";
              const msgLang = msg.response_language || activeResponseLanguage;
              const matchedVoice = !isUser
                ? findMatchingBrowserVoice(browserVoices, msgLang)
                : null;
              const isSpeaking = speakingMessageId === msg.message_id;

              return (
                <div
                  key={msg.message_id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3.5 shadow-sm ${
                      isUser
                        ? "bg-[#E7F1E3] text-[#173B28] rounded-br-md"
                        : "bg-white border border-[#DCE8DD] text-[#173B28] rounded-bl-md"
                    }`}
                  >
                    {!isUser && msg.immediate_danger && (
                      <div className="mb-3 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900">
                        <div className="flex items-center gap-2 font-bold">
                          <AlertTriangle size={15} className="text-red-600" />
                          <span>{t("rag.urgentBannerTitle")}</span>
                        </div>
                        <p className="mt-1 leading-5">
                          {t("rag.urgentBannerBody")}
                        </p>
                      </div>
                    )}

                    {!isUser && (
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        {msg.insufficient_documentation && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
                            <Info size={12} />
                            {t("rag.insufficientDocsBadge")}
                          </span>
                        )}
                        {msg.needs_clarification && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F1E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#176B3A]">
                            <HelpCircle size={12} />
                            {t("rag.clarificationBadge")}
                          </span>
                        )}
                      </div>
                    )}

                    <p className="whitespace-pre-wrap text-sm leading-6">
                      {msg.text}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#718575]">
                      <span>
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {msg.input_mode === "voice" ? " · Voice" : ""}
                      </span>

                      {isUser && (
                        <button
                          type="button"
                          onClick={() => setDeleteMessageTarget(msg)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-red-600 hover:bg-red-50"
                          aria-label={t("conversation.delete", {
                            defaultValue: "Delete message",
                          })}
                        >
                          <Trash2 size={12} />
                          <span>
                            {t("conversation.delete", {
                              defaultValue: "Delete",
                            })}
                          </span>
                        </button>
                      )}

                      {!isUser && (
                        <div className="flex items-center gap-2">
                          {matchedVoice ? (
                            <button
                              type="button"
                              onClick={() => handleSpeak(msg)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE8DD] px-2 py-1 text-[11px] font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                            >
                              {isSpeaking ? (
                                <>
                                  <VolumeX size={12} />
                                  <span>{t("rag.stopReading")}</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 size={12} />
                                  <span>{t("rag.readAloud")}</span>
                                </>
                              )}
                            </button>
                          ) : (
                            <span
                              className="text-[10px] text-[#8B9A90]"
                              title={t("rag.ttsUnavailable")}
                            >
                              {t("rag.ttsUnavailable")}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Citations: concise title + section by default; full excerpts only when requested */}
                    {!isUser && msg.citations && msg.citations.length > 0 && (
                      <div className="mt-3 border-t border-[#EEF4EB] pt-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#176B3A]">
                            {t("rag.sourcesTitle")} ({msg.citations.length})
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSources((prev) => ({
                                ...prev,
                                [msg.message_id]: !prev[msg.message_id],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2F8F4E] hover:underline"
                          >
                            <span>
                              {expandedSources[msg.message_id]
                                ? t("rag.hideSourceContent", {
                                    defaultValue: "Hide excerpt",
                                  })
                                : t("rag.viewSourceContent", {
                                    defaultValue: "View excerpt",
                                  })}
                            </span>
                            {expandedSources[msg.message_id] ? (
                              <ChevronUp size={13} />
                            ) : (
                              <ChevronDown size={13} />
                            )}
                          </button>
                        </div>

                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {msg.citations.map((cite, idx) => (
                            <span
                              key={`pill-${cite.documentId}-${cite.chunkIndex}-${idx}`}
                              className="inline-flex items-center gap-1 rounded-full border border-[#DCE8DD] bg-[#FAFBF7] px-2.5 py-0.5 text-[11px] font-medium text-[#173B28]"
                            >
                              <span>{cite.title}</span>
                              {cite.sectionTitle ? (
                                <span className="text-[#2F8F4E]">
                                  · {cite.sectionTitle}
                                </span>
                              ) : null}
                            </span>
                          ))}
                        </div>

                        {expandedSources[msg.message_id] && (
                          <div className="mt-2 space-y-2">
                            {msg.citations.map((cite, idx) => (
                              <div
                                key={`${cite.documentId}-${cite.chunkIndex}-${idx}`}
                                className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-2.5 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#173B28]">
                                  <span>
                                    {cite.title}
                                    {cite.sectionTitle
                                      ? ` — ${cite.sectionTitle}`
                                      : ""}
                                  </span>
                                  <span className="text-[10px] uppercase text-[#2F8F4E]">
                                    {cite.category} · {cite.language} ·{" "}
                                    {Math.round(cite.score * 100)}%
                                  </span>
                                </div>
                                <p className="mt-1 text-[#5C7764]">
                                  {cite.excerpt}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* STEP 3: Advisor Recommendations */}
          {displayedAdvisors.length > 0 && (
            <section className="mt-6 rounded-3xl border border-[#BBD8C0] bg-[#E7F1E3]/55 p-5 sm:p-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold text-[#173B28] sm:text-lg">
                    {recommendations.length > 0
                      ? recommendationHeader || t("rag.recommendationsHeading")
                      : t("rag.allAdvisorsTitle")}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5C7764]">
                    {t("rag.recommendationsSubheading")}
                  </p>
                </div>

                {recommendations.length > 0 &&
                  recommendations.length < 3 && (
                    <button
                      type="button"
                      onClick={() => setShowAllAdvisors((prev) => !prev)}
                      className="self-start rounded-full border border-[#2F8F4E]/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#FAFBF7]"
                    >
                      {showAllAdvisors
                        ? t("rag.hideAllAdvisors")
                        : t("rag.viewAllAdvisors")}
                    </button>
                  )}
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-3">
                {displayedAdvisors.map((advisor) => {
                  const Icon = ADVISOR_ICONS[advisor.advisor_type];
                  const isRecommended = recommendations.some(
                    (r) => r.advisor_type === advisor.advisor_type,
                  );
                  const availStatus =
                    advisor.availability?.status || "unavailable";

                  return (
                    <article
                      key={advisor.advisor_type}
                      className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition ${
                        isRecommended
                          ? "border-[#2F8F4E]"
                          : "border-[#DCE8DD]"
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                            <Icon size={19} />
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              availStatus === "available"
                                ? "bg-[#E7F1E3] text-[#176B3A]"
                                : availStatus === "active_outside_hours"
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-gray-100 text-gray-600"
                            }`}
                          >
                            {t(`rag.availability.${availStatus}`)}
                          </span>
                        </div>

                        <p className="mt-3 text-[10px] font-bold uppercase tracking-wider text-[#2F8F4E]">
                          {advisor.advisor_type}
                        </p>
                        <h3 className="text-base font-bold text-[#173B28]">
                          {advisor.advisor_title}
                        </h3>
                        {advisor.availability?.sample_advisor_name && (
                          <p className="mt-0.5 text-[11px] text-[#718575]">
                            {advisor.availability.sample_advisor_name}
                            {advisor.availability.working_hours
                              ? ` · ${advisor.availability.working_hours.start}–${advisor.availability.working_hours.end}`
                              : ""}
                          </p>
                        )}
                        <p className="mt-2 text-xs leading-5 text-[#5C7764]">
                          {advisor.reason}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => openConsentModal(advisor)}
                        disabled={availStatus === "unavailable"}
                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F8F4E] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:bg-gray-300"
                      >
                        <span>{t("rag.connectButton")}</span>
                        <ArrowRight size={14} />
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Voice Transcript Review Box */}
        {pendingTranscript && (
          <section className="mt-4 rounded-2xl border border-[#2F8F4E]/40 bg-white p-4 shadow-md">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#173B28]">
                  {t("rag.reviewTranscriptTitle")}
                </h3>
                <p className="mt-0.5 text-xs text-[#5C7764]">
                  {pendingTranscript.note || t("rag.reviewTranscriptHint")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingTranscript(null)}
                className="rounded-lg p-1 text-[#718575] hover:bg-[#E7F1E3]"
              >
                <X size={16} />
              </button>
            </div>

            <textarea
              rows={3}
              value={pendingTranscript.edited}
              onChange={(e) =>
                setPendingTranscript((prev) =>
                  prev ? { ...prev, edited: e.target.value } : null,
                )
              }
              placeholder={t("rag.inputPlaceholder")}
              className="mt-3 w-full rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
            />

            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingTranscript(null)}
                className="rounded-xl border border-[#DCE8DD] px-3.5 py-2 text-xs font-semibold text-[#5C7764] hover:bg-[#FAFBF7]"
              >
                {t("rag.discardTranscript")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputText(pendingTranscript.edited);
                  setPendingTranscript(null);
                  window.setTimeout(() => inputRef.current?.focus(), 50);
                }}
                disabled={!pendingTranscript.edited.trim()}
                className="rounded-xl border border-[#2F8F4E] px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] disabled:opacity-40"
              >
                {t("rag.useTranscript")}
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleSend(
                    pendingTranscript.edited,
                    "voice",
                    pendingTranscript.original,
                  )
                }
                disabled={!pendingTranscript.edited.trim() || sending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F8F4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#176B3A] disabled:opacity-50"
              >
                <Send size={13} />
                <span>{t("rag.send")}</span>
              </button>
            </div>
          </section>
        )}

        {/* Composer */}
        <footer className="sticky bottom-3 mt-5 rounded-2xl border border-[#DCE8DD] bg-white p-3 shadow-lg">
          <VoiceStatusBanner
            errorKey={voice.errorKey}
            limitReached={voice.limitReached}
            onDismissError={voice.clearError}
          />

          {transcribing && (
            <div className="mb-2 rounded-xl bg-[#E7F1E3] px-3 py-2 text-xs font-medium text-[#176B3A]">
              {t("rag.transcribing")}
            </div>
          )}

          {voice.activeStatus === "recording" ? (
            <VoiceRecorderActiveBar
              elapsedMs={voice.elapsedMs}
              onStop={voice.stopRecording}
              onCancel={voice.cancelRecording}
            />
          ) : voice.activeStatus === "preview" ||
            voice.activeStatus === "uploading" ? (
            <VoicePreviewBar
              previewUrl={voice.previewUrl}
              durationMs={voice.recordedDurationMs}
              uploading={voice.activeStatus === "uploading" || transcribing}
              uploadFailed={voice.errorKey === "voice.errors.uploadFailed"}
              onSend={() => void voice.handleSend()}
              onDiscard={voice.discardRecording}
            />
          ) : (
            <div className="flex items-end gap-2">
              <VoiceMicButton
                isSupported={voice.isSupported}
                permissionDenied={voice.permissionDenied}
                disabled={sending || transcribing}
                onClick={() => void voice.handleMicClick()}
              />

              <textarea
                ref={inputRef}
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder={t("rag.inputPlaceholder")}
                disabled={sending}
                className="flex-1 resize-none rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] outline-none transition placeholder:text-[#8AA38F] focus:border-[#2F8F4E] focus:bg-white"
              />

              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={!inputText.trim() || sending}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#2F8F4E] px-4 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send size={16} />
                <span className="hidden sm:inline">
                  {sending ? t("rag.sending") : t("rag.send")}
                </span>
              </button>
            </div>
          )}

          <VoiceNoticeModal
            open={voice.noticeOpen}
            onContinue={() => void voice.handleNoticeContinue()}
            onUseText={voice.handleNoticeUseText}
          />
        </footer>
      </div>

      {/* STEP 4: Explicit Consent & Handoff Modal */}
      {consentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#DCE8DD] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#173B28]">
                    {t("rag.consentModal.title", {
                      advisor: consentTarget.advisor_title,
                    })}
                  </h2>
                  <p className="text-xs text-[#5C7764]">
                    {t("rag.consentModal.subtitle")}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setConsentTarget(null)}
                className="rounded-lg p-1.5 text-[#718575] hover:bg-[#E7F1E3]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 space-y-2.5">
              {(
                [
                  {
                    value: "none",
                    title: t("rag.consentModal.scopeNoneTitle"),
                    desc: t("rag.consentModal.scopeNoneDesc"),
                  },
                  {
                    value: "summary",
                    title: t("rag.consentModal.scopeSummaryTitle"),
                    desc: t("rag.consentModal.scopeSummaryDesc"),
                  },
                  {
                    value: "selected_messages",
                    title: t("rag.consentModal.scopeSelectedTitle"),
                    desc: t("rag.consentModal.scopeSelectedDesc"),
                  },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.value}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                    consentScope === opt.value
                      ? "border-[#2F8F4E] bg-[#E7F1E3]/50"
                      : "border-[#DCE8DD] bg-[#FAFBF7]"
                  }`}
                >
                  <input
                    type="radio"
                    name="consent-scope"
                    checked={consentScope === opt.value}
                    onChange={() => setConsentScope(opt.value)}
                    className="mt-1 accent-[#2F8F4E]"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#173B28]">
                      {opt.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#5C7764]">{opt.desc}</p>
                  </div>
                </label>
              ))}
            </div>

            {consentScope !== "none" && (
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-semibold text-[#173B28]">
                  {t("rag.consentModal.summaryLabel")}
                </label>
                <textarea
                  rows={3}
                  value={consentSummary}
                  onChange={(e) => setConsentSummary(e.target.value)}
                  className="w-full rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] p-3 text-xs text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                />
              </div>
            )}

            {consentScope === "selected_messages" && messages.length > 0 && (
              <div className="mt-4 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-3">
                {messages.map((m) => (
                  <label
                    key={m.message_id}
                    className="flex items-start gap-2 text-xs text-[#173B28]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedMsgIds.includes(m.message_id)}
                      onChange={(e) => {
                        setSelectedMsgIds((prev) =>
                          e.target.checked
                            ? [...prev, m.message_id]
                            : prev.filter((id) => id !== m.message_id),
                        );
                      }}
                      className="mt-0.5 accent-[#2F8F4E]"
                    />
                    <span className="line-clamp-2">
                      <strong>{m.sender === "user" ? "You" : "AI"}:</strong>{" "}
                      {m.text}
                    </span>
                  </label>
                ))}
              </div>
            )}

            <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-3 text-xs font-medium text-[#173B28]">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => {
                  setConsentChecked(e.target.checked);
                  setConsentError("");
                }}
                className="mt-0.5 h-4 w-4 accent-[#2F8F4E]"
              />
              <span>{t("rag.consentModal.consentCheckbox")}</span>
            </label>

            {consentError && (
              <p className="mt-2 text-xs font-semibold text-red-600">
                {consentError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConsentTarget(null)}
                disabled={connectingAdvisor}
                className="rounded-xl border border-[#DCE8DD] px-4 py-2.5 text-xs font-semibold text-[#5C7764] hover:bg-[#FAFBF7]"
              >
                {t("rag.consentModal.cancel")}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmConnect()}
                disabled={connectingAdvisor}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#176B3A] disabled:opacity-60"
              >
                <Check size={14} />
                <span>
                  {connectingAdvisor
                    ? t("rag.consentModal.connecting")
                    : t("rag.consentModal.confirmButton")}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Delete Message Confirmation Modal */}
      {deleteMessageTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE8DD] bg-white p-6 shadow-2xl">
            <h2 className="text-base font-bold text-[#173B28]">
              {t("rag.deleteMessageModal.title", {
                defaultValue: "Delete this message?",
              })}
            </h2>
            <p className="mt-2 text-xs leading-5 text-[#5C7764]">
              {t("rag.deleteMessageModal.body", {
                defaultValue:
                  "This message will be permanently deleted from SafePath. This action cannot be undone.",
              })}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteMessageTarget(null)}
                className="rounded-xl border border-[#DCE8DD] px-4 py-2 text-xs font-semibold text-[#5C7764] hover:bg-[#FAFBF7]"
              >
                {t("conversation.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteMessage()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingItem
                  ? t("rag.deleting", { defaultValue: "Deleting..." })
                  : t("conversation.delete", { defaultValue: "Delete" })}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Entire Conversation Confirmation Modal */}
      {deleteConvoTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE8DD] bg-white p-6 shadow-2xl">
            <h2 className="text-base font-bold text-[#173B28]">
              {t("rag.deleteConversationModal.title", {
                defaultValue: "Permanently delete this conversation?",
              })}
            </h2>
            <p className="mt-2 text-xs leading-5 text-[#5C7764]">
              {t("rag.deleteConversationModal.body", {
                defaultValue:
                  "This will permanently delete the entire conversation, all messages, and associated summaries from SafePath. This action cannot be undone. Note: deleting SafePath data does not delete prompts already processed by Addis AI.",
              })}
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setDeleteConvoTargetId(null)}
                className="rounded-xl border border-[#DCE8DD] px-4 py-2 text-xs font-semibold text-[#5C7764] hover:bg-[#FAFBF7]"
              >
                {t("conversation.cancel", { defaultValue: "Cancel" })}
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteConversation()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingItem
                  ? t("rag.deleting", { defaultValue: "Deleting..." })
                  : t("rag.deleteConversationConfirm", {
                      defaultValue: "Delete permanently",
                    })}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
