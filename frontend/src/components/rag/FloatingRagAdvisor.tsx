import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronUp,
  Heart,
  History,
  Info,
  Languages,
  Lock,
  Maximize2,
  MessageCircle,
  Mic,
  Minimize2,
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
import { useLanguage } from "../../context/LanguageContext";
import type { Language } from "../../types/session";
import { getSafelinkId } from "../../services/session";
import { OPEN_RAG_ADVISOR_EVENT } from "../../utils/ragWidgetEvent";
import RagMessageRenderer from "./RagMessageRenderer";
import {
  VoiceRecorderActiveBar,
  VoiceStatusBanner,
  useVoiceComposer,
} from "../voice/VoiceComposerControls";
import VoiceNoticeModal from "../voice/VoiceNoticeModal";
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
} from "../../api/ragApi";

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
  return voices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ?? null;
}

export default function FloatingRagAdvisor() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const { language, setLanguage } = useLanguage();

  const [sessionId] = useState(() => getSafelinkId());

  // Widget open / minimize state persisted across route transitions
  const [isOpen, setIsOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    return sessionStorage.getItem("safepath_rag_widget_open") === "1";
  });
  const [isMinimized, setIsMinimized] = useState(() => {
    if (typeof window === "undefined") return false;
    return sessionStorage.getItem("safepath_rag_widget_minimized") === "1";
  });

  // Conversation state
  const [conversation, setConversation] = useState<RagConversationData | null>(
    null,
  );
  const [messages, setMessages] = useState<RagMessageItem[]>([]);
  const [selectedLang, setSelectedLang] = useState<Language | "auto">(language);
  const [autoDetect, setAutoDetect] = useState(true);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const [inputText, setInputText] = useState("");
  const [pendingVoiceMeta, setPendingVoiceMeta] = useState<{
    originalTranscript: string;
    note: string;
    detectedLanguage: Language | null;
  } | null>(null);
  const [voiceUiError, setVoiceUiError] = useState("");

  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [transcribing, setTranscribing] = useState(false);

  // Capabilities & TTS
  const [capabilities, setCapabilities] = useState<LanguageVoiceCapability[]>(
    [],
  );
  const [availabilityMap, setAvailabilityMap] = useState<
    Record<RagAdvisorType, AdvisorAvailabilityInfo> | null
  >(null);
  const [browserVoices, setBrowserVoices] = useState<SpeechSynthesisVoice[]>(
    [],
  );
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(
    null,
  );

  // Recommendations & Sources
  const [recommendations, setRecommendations] = useState<
    RagAdvisorRecommendation[]
  >([]);
  const [allAdvisors, setAllAdvisors] = useState<RagAdvisorRecommendation[]>(
    [],
  );
  const [showAllAdvisors, setShowAllAdvisors] = useState(false);
  const [recsDismissed, setRecsDismissed] = useState(false);
  const [expandedSources, setExpandedSources] = useState<
    Record<string, boolean>
  >({});

  // History & Deletion
  const [conversationHistory, setConversationHistory] = useState<
    RagConversationSummary[]
  >([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteMsgTarget, setDeleteMsgTarget] =
    useState<RagMessageItem | null>(null);
  const [deleteConvoId, setDeleteConvoId] = useState<string | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  // Explicit Consent Handoff Modal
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

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const autoTranscribeGuardRef = useRef(false);

  const activeResponseLanguage: Language =
    selectedLang === "auto" ? language : selectedLang;

  // Sync open/minimized state in sessionStorage
  useEffect(() => {
    try {
      sessionStorage.setItem("safepath_rag_widget_open", isOpen ? "1" : "0");
      sessionStorage.setItem(
        "safepath_rag_widget_minimized",
        isMinimized ? "1" : "0",
      );
    } catch {
      // Ignore storage failures
    }
  }, [isOpen, isMinimized]);

  // Listen to global open triggers (dashboard card, advisor chat button, or ?openRag=1)
  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true);
      setIsMinimized(false);
    };
    window.addEventListener(OPEN_RAG_ADVISOR_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_RAG_ADVISOR_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("openRag") === "1") {
      setIsOpen(true);
      setIsMinimized(false);
    }
  }, [location.search]);

  // Browser TTS voices check
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const syncVoices = () => setBrowserVoices(window.speechSynthesis.getVoices());
    syncVoices();
    window.speechSynthesis.addEventListener?.("voiceschanged", syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", syncVoices);
      window.speechSynthesis.cancel();
    };
  }, []);

  // Load initial encrypted RAG conversation + capabilities once when authenticated
  useEffect(() => {
    if (!sessionId || loadedOnce) return;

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
          const msgs = convoRes.conversation.messages || [];
          setMessages(msgs);

          const lastAssistant = [...msgs]
            .reverse()
            .find((m) => m.sender === "assistant");
          if (lastAssistant && lastAssistant.recommendations?.length > 0) {
            const avail =
              convoRes.advisor_availability || capsRes.advisor_availability;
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
          }
        }
        setLoadedOnce(true);
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load SafePath General Advisor.",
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
  }, [sessionId, loadedOnce, t]);

  // Auto-scroll messages when new content arrives or popup opens
  useEffect(() => {
    if (isOpen && !isMinimized) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, recommendations.length, isOpen, isMinimized]);

  // Voice recording -> automatic STT on Stop -> editable text placed inside chat input box (never auto-sent)
  const voice = useVoiceComposer({
    ownerKey: conversation?.rag_conversation_id || `floating-rag-${sessionId}`,
    role: "user",
    noticeIdentity: sessionId || "user",
    onFocusTextComposer: () => {
      window.setTimeout(() => inputRef.current?.focus(), 60);
    },
    onUpload: async ({ blob, mimeType, signal }) => {
      setTranscribing(true);
      setError("");
      setVoiceUiError("");
      try {
        const res = await transcribeRagVoiceNote({
          sessionId,
          blob,
          mimeType,
          preferredLanguage: selectedLang,
          signal,
        });

        const transcript = (res.transcript || "").trim();
        if (transcript) {
          setInputText((prev) =>
            prev.trim() ? `${prev.trim()} ${transcript}` : transcript,
          );
          setPendingVoiceMeta({
            originalTranscript: transcript,
            note:
              res.message ||
              t("rag.reviewTranscriptHint", {
                defaultValue:
                  "Please review and edit the transcribed text below before clicking Send.",
              }),
            detectedLanguage: res.detectedLanguage,
          });
        } else {
          setVoiceUiError(
            res.message ||
              "Speech could not be transcribed automatically. You can type your message directly below.",
          );
        }
      } catch (err) {
        setVoiceUiError(
          err instanceof Error
            ? err.message
            : "Voice transcription failed. Please type your message below.",
        );
      } finally {
        setTranscribing(false);
        // Immediately discard ephemeral client blob so raw audio is never retained
        voice.discardRecording();
        window.setTimeout(() => inputRef.current?.focus(), 60);
      }
    },
  });

  // Automatically convert speech to text right when recording stops (no intermediate audio-send step)
  useEffect(() => {
    if (voice.activeStatus === "preview" && !autoTranscribeGuardRef.current) {
      autoTranscribeGuardRef.current = true;
      void voice.handleSend();
    } else if (voice.activeStatus !== "preview") {
      autoTranscribeGuardRef.current = false;
    }
  }, [voice.activeStatus, voice]);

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

  if (!sessionId) {
    return null;
  }

  const handleLanguageSelect = (val: Language | "auto") => {
    setSelectedLang(val);
    if (val === "auto") {
      setAutoDetect(true);
    } else {
      setAutoDetect(false);
      setLanguage(val);
    }
  };

  const handleMicPress = () => {
    setVoiceUiError("");
    if (!voice.isSupported) {
      setVoiceUiError(
        t("voice.errors.unsupported", {
          defaultValue:
            "Voice recording is unavailable in this browser or non-HTTPS context. Please use text input.",
        }),
      );
      inputRef.current?.focus();
      return;
    }
    if (voice.permissionDenied) {
      setVoiceUiError(
        t("voice.errors.permissionDenied", {
          defaultValue:
            "Microphone permission was denied. Enable microphone access in browser settings or type below.",
        }),
      );
      inputRef.current?.focus();
      return;
    }
    void voice.handleMicClick();
  };

  const handleSend = async () => {
    const cleanText = inputText.trim();
    if (!cleanText || sending || transcribing) return;

    const usedVoice = Boolean(pendingVoiceMeta);
    const originalTranscript = pendingVoiceMeta?.originalTranscript ?? null;

    setSending(true);
    setError("");
    try {
      const res = await sendRagMessage({
        sessionId,
        ragConversationId: conversation?.rag_conversation_id,
        message: cleanText,
        preferredLanguage: selectedLang,
        autoDetectLanguage: autoDetect,
        inputMode: usedVoice ? "voice" : "text",
        originalTranscript,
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
      setRecsDismissed(false);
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

      setInputText("");
      setPendingVoiceMeta(null);
      setVoiceUiError("");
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
      setRecsDismissed(false);
      setPendingVoiceMeta(null);
      setHistoryOpen(false);
      void fetchRagConversations(sessionId)
        .then(setConversationHistory)
        .catch(() => {});
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start a new conversation.",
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
      setRecsDismissed(false);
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
    if (!conversation || !deleteMsgTarget || deletingItem) return;
    try {
      setDeletingItem(true);
      setError("");
      const updated = await deleteRagMessage(
        conversation.rag_conversation_id,
        deleteMsgTarget.message_id,
        sessionId,
      );
      setConversation(updated);
      setMessages(updated.messages || []);
      setDeleteMsgTarget(null);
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
    if (!deleteConvoId || deletingItem) return;
    try {
      setDeletingItem(true);
      setError("");
      await deleteRagConversation(deleteConvoId, sessionId);
      setConversationHistory((prev) =>
        prev.filter((c) => c.rag_conversation_id !== deleteConvoId),
      );
      if (conversation?.rag_conversation_id === deleteConvoId) {
        setConversation(null);
        setMessages([]);
        setRecommendations([]);
        setAllAdvisors([]);
        setShowAllAdvisors(false);
      }
      setDeleteConvoId(null);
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
    if (!matchedVoice) return;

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
      setIsMinimized(true);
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

  const displayedAdvisors = recsDismissed
    ? []
    : showAllAdvisors
      ? fallbackAllAdvisors
      : recommendations;

  const isOnAdvisorChatPage = location.pathname.startsWith(
    "/user/dashboard/chat",
  );

  // Floating launcher button (Closed state)
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => {
          setIsOpen(true);
          setIsMinimized(false);
        }}
        aria-label="Open SafePath General Advisor"
        className={`fixed z-40 inline-flex items-center gap-2.5 rounded-full bg-[#176B3A] px-4 py-3 text-sm font-semibold text-white shadow-xl ring-4 ring-[#E7F1E3]/80 transition hover:bg-[#12542d] focus:outline-none focus:ring-[#2F8F4E]/40 ${
          isOnAdvisorChatPage
            ? "bottom-24 right-4 sm:bottom-20 sm:right-5"
            : "bottom-5 right-4 sm:bottom-6 sm:right-6"
        }`}
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15">
          <Bot size={17} />
        </span>
        <span className="pr-0.5">General Advisor</span>
        {messages.length > 0 && (
          <span className="rounded-full bg-[#FAFBF7] px-2 py-0.5 text-[10px] font-bold text-[#176B3A]">
            {messages.length}
          </span>
        )}
      </button>
    );
  }

  // Minimized persistent bar
  if (isMinimized) {
    return (
      <div
        className={`fixed z-40 flex items-center gap-2 rounded-2xl border border-[#BBD8C0] bg-white px-3.5 py-2.5 shadow-xl ${
          isOnAdvisorChatPage
            ? "bottom-24 right-4 sm:bottom-20 sm:right-5"
            : "bottom-5 right-4 sm:bottom-6 sm:right-6"
        }`}
      >
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="flex items-center gap-2 text-left"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
            <Bot size={17} />
          </span>
          <div>
            <p className="text-xs font-bold text-[#173B28]">
              SafePath General Advisor
            </p>
            <p className="text-[10px] text-[#5C7764]">
              {messages.length > 0
                ? `${messages.length} messages · Click to resume`
                : "Click to open assistant"}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          aria-label="Expand General Advisor"
          className="rounded-lg p-1.5 text-[#176B3A] hover:bg-[#E7F1E3]"
        >
          <Maximize2 size={14} />
        </button>
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Close General Advisor"
          className="rounded-lg p-1.5 text-[#5C7764] hover:bg-gray-100"
        >
          <X size={14} />
        </button>
      </div>
    );
  }

  // Open floating chat popup (responsive mobile & desktop, preserves state across routes)
  return (
    <div
      role="dialog"
      aria-label="SafePath General Advisor"
      className="fixed bottom-3 right-3 left-3 z-40 flex h-[min(82dvh,640px)] flex-col overflow-hidden rounded-3xl border border-[#C9DCCB] bg-[#FAFBF7] shadow-2xl sm:left-auto sm:bottom-5 sm:right-5 sm:w-[440px]"
    >
      {/* Popup Header */}
      <header className="shrink-0 border-b border-[#DCE8DD] bg-white px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
              <Bot size={19} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-bold text-[#173B28]">
                  SafePath General Advisor
                </h2>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E7F1E3] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#176B3A]">
                  <Sparkles size={9} />
                  AI
                </span>
              </div>
              <p className="flex items-center gap-1 truncate text-[10px] text-[#5C7764]">
                <Lock size={10} className="shrink-0 text-[#2F8F4E]" />
                <span>Encrypted general guidance · Not a human doctor/lawyer</span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setHistoryOpen((p) => !p)}
              title={t("rag.historyButton")}
              aria-label={t("rag.historyButton")}
              className={`rounded-lg p-1.5 transition ${
                historyOpen
                  ? "bg-[#E7F1E3] text-[#176B3A]"
                  : "text-[#5C7764] hover:bg-[#F3F7F1]"
              }`}
            >
              <History size={15} />
            </button>
            <button
              type="button"
              onClick={() => void handleNewConversation()}
              title={t("rag.newConversation")}
              aria-label={t("rag.newConversation")}
              className="rounded-lg p-1.5 text-[#5C7764] hover:bg-[#F3F7F1] hover:text-[#176B3A]"
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              title="Minimize"
              aria-label="Minimize General Advisor"
              className="rounded-lg p-1.5 text-[#5C7764] hover:bg-[#F3F7F1]"
            >
              <Minimize2 size={15} />
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              title="Close"
              aria-label="Close General Advisor"
              className="rounded-lg p-1.5 text-[#5C7764] hover:bg-red-50 hover:text-red-700"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Compact Language Switcher Bar */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF4EB] pt-2">
          <div className="flex items-center gap-1 text-[11px] font-medium text-[#5C7764]">
            <Languages size={13} className="text-[#2F8F4E]" />
            <span>{t("rag.preferredLanguageLabel")}:</span>
          </div>

          <div className="flex flex-wrap gap-1">
            {(
              [
                { value: "auto", label: t("rag.autoDetect") },
                { value: "en", label: "EN" },
                { value: "am", label: "አማ" },
                { value: "om", label: "OM" },
                { value: "ti", label: "ትግ" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleLanguageSelect(opt.value)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition ${
                  selectedLang === opt.value
                    ? "bg-[#176B3A] text-white"
                    : "bg-[#F3F7F1] text-[#173B28] hover:bg-[#E7F1E3]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {activeCapability && (
          <p className="mt-1 flex items-center gap-1 text-[10px] text-[#5C7764]">
            <Info size={11} className="shrink-0 text-[#2F8F4E]" />
            <span className="truncate">{activeCapability.stt_note}</span>
          </p>
        )}
      </header>

      {/* Conversation History Drawer inside popup */}
      {historyOpen && (
        <div className="shrink-0 border-b border-[#DCE8DD] bg-white px-4 py-3 max-h-52 overflow-y-auto">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-bold text-[#173B28]">
              {t("rag.historyTitle")}
            </p>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="text-xs text-[#5C7764] hover:text-[#173B28]"
            >
              Close
            </button>
          </div>
          {conversationHistory.length === 0 ? (
            <p className="text-xs text-[#5C7764]">{t("rag.historyEmpty")}</p>
          ) : (
            <div className="space-y-1.5">
              {conversationHistory.map((item) => {
                const isCurrent =
                  conversation?.rag_conversation_id ===
                  item.rag_conversation_id;
                return (
                  <div
                    key={item.rag_conversation_id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                      isCurrent
                        ? "border-[#2F8F4E] bg-[#E7F1E3]/50"
                        : "border-[#DCE8DD] bg-[#FAFBF7]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void handleSelectConversation(item.rag_conversation_id)
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-semibold text-[#173B28]">
                        {item.preview || t("rag.untitledConversation")}
                      </p>
                      <p className="text-[10px] text-[#5C7764]">
                        {item.message_count} {t("rag.messagesCountLabel")} ·{" "}
                        {new Date(item.updatedAt).toLocaleString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConvoId(item.rag_conversation_id)}
                      aria-label={t("rag.deleteConversation")}
                      className="rounded p-1 text-[#718575] hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Messages & Dynamic Recommendations Scroll Area */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {loading ? (
          <div className="py-10 text-center text-xs text-[#5C7764]">
            Loading private conversation...
          </div>
        ) : messages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#C9DCCB] bg-white px-4 py-6 text-center">
            <Bot size={26} className="mx-auto text-[#2F8F4E]" />
            <h3 className="mt-2 text-sm font-bold text-[#173B28]">
              {t("rag.emptyStateTitle")}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#5C7764]">
              {t("rag.emptyStateBody")}
            </p>
          </div>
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
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                    isUser
                      ? "bg-[#176B3A] text-white"
                      : "border border-[#DCE8DD] bg-white text-[#173B28]"
                  }`}
                >
                  {/* Warning badges on assistant messages */}
                  {!isUser && msg.immediate_danger && (
                    <div className="mb-2 flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-800">
                      <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                      <span>{t("rag.urgentBannerTitle")}</span>
                    </div>
                  )}

                  {!isUser && msg.insufficient_documentation && (
                    <div className="mb-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      <Info size={11} />
                      <span>{t("rag.insufficientDocsBadge")}</span>
                    </div>
                  )}

                  {/* Message Body */}
                  {isUser ? (
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-white">
                      {msg.text}
                    </p>
                  ) : (
                    <RagMessageRenderer
                      text={msg.text}
                      isDanger={msg.immediate_danger}
                    />
                  )}

                  {/* Timestamp + Actions */}
                  <div
                    className={`mt-2 flex items-center justify-between gap-2 text-[10px] ${
                      isUser ? "text-white/75" : "text-[#718575]"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>
                        {new Date(msg.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {msg.input_mode === "voice" && <span>· Voice</span>}
                      {isUser && (
                        <button
                          type="button"
                          onClick={() => setDeleteMsgTarget(msg)}
                          aria-label="Delete message"
                          className="rounded p-0.5 text-white/75 hover:bg-white/15 hover:text-white"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>

                    {!isUser && matchedVoice && (
                      <button
                        type="button"
                        onClick={() => handleSpeak(msg)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#DCE8DD] px-1.5 py-0.5 text-[10px] font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                      >
                        {isSpeaking ? (
                          <>
                            <VolumeX size={11} />
                            <span>{t("rag.stopReading")}</span>
                          </>
                        ) : (
                          <>
                            <Volume2 size={11} />
                            <span>{t("rag.readAloud")}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Verified Sources / Citations */}
                  {!isUser && msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 border-t border-[#EEF4EB] pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[#176B3A]">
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
                          className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#2F8F4E] hover:underline"
                        >
                          <span>
                            {expandedSources[msg.message_id] ? "Hide" : "Details"}
                          </span>
                          {expandedSources[msg.message_id] ? (
                            <ChevronUp size={12} />
                          ) : (
                            <ChevronDown size={12} />
                          )}
                        </button>
                      </div>

                      <div className="mt-1 flex flex-wrap gap-1">
                        {msg.citations.map((cite, idx) => (
                          <span
                            key={`cite-${cite.documentId}-${cite.chunkIndex}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full border border-[#DCE8DD] bg-[#FAFBF7] px-2 py-0.5 text-[10px] font-medium text-[#173B28]"
                          >
                            <span className="truncate max-w-[160px]">
                              {cite.title}
                            </span>
                            {cite.pageNumber ? (
                              <span className="text-[#5C7764]">
                                p.{cite.pageNumber}
                              </span>
                            ) : null}
                          </span>
                        ))}
                      </div>

                      {expandedSources[msg.message_id] && (
                        <div className="mt-2 space-y-1.5">
                          {msg.citations.map((cite, idx) => (
                            <div
                              key={`det-${cite.documentId}-${cite.chunkIndex}-${idx}`}
                              className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-2 text-[11px]"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1 font-semibold text-[#173B28]">
                                <span>
                                  {cite.title}
                                  {cite.sectionTitle
                                    ? ` — ${cite.sectionTitle}`
                                    : ""}
                                  {cite.pageNumber
                                    ? ` (Page ${cite.pageNumber})`
                                    : ""}
                                </span>
                                <span className="text-[9px] uppercase text-[#2F8F4E]">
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

        {/* Dismissible Recommended Human Advisors Card */}
        {displayedAdvisors.length > 0 && (
          <section className="rounded-2xl border border-[#BBD8C0] bg-[#E7F1E3]/70 p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#173B28]">
                  {recommendations.length > 0
                    ? t("rag.recommendationsHeading")
                    : t("rag.allAdvisorsTitle")}
                </p>
                <p className="text-[10px] text-[#5C7764]">
                  {t("rag.recommendationsSubheading")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecsDismissed(true)}
                aria-label="Dismiss advisor suggestion"
                className="rounded p-1 text-[#5C7764] hover:bg-white/70"
              >
                <X size={13} />
              </button>
            </div>

            <div className="mt-2.5 space-y-2">
              {displayedAdvisors.map((advisor) => {
                const Icon = ADVISOR_ICONS[advisor.advisor_type];
                const availStatus =
                  advisor.availability?.status || "unavailable";
                return (
                  <div
                    key={advisor.advisor_type}
                    className="rounded-xl border border-[#C9DCCB] bg-white p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E7F1E3] text-[#176B3A]">
                          <Icon size={14} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#173B28]">
                            {advisor.advisor_title}
                          </p>
                          <p className="text-[10px] text-[#5C7764]">
                            {t(`rag.availability.${availStatus}`)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openConsentModal(advisor)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#176B3A] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#12542d]"
                      >
                        <span>Connect</span>
                        <ArrowRight size={12} />
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-[#5C7764]">
                      {advisor.reason}
                    </p>
                  </div>
                );
              })}
            </div>

            {recommendations.length > 0 && recommendations.length < 3 && (
              <button
                type="button"
                onClick={() => setShowAllAdvisors((p) => !p)}
                className="mt-2 text-[11px] font-semibold text-[#176B3A] hover:underline"
              >
                {showAllAdvisors
                  ? t("rag.hideAllAdvisors")
                  : t("rag.viewAllAdvisors")}
              </button>
            )}
          </section>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Composer Footer (Multiline Text + Voice-to-Text Review + Manual Send) */}
      <footer className="shrink-0 border-t border-[#DCE8DD] bg-white px-3.5 py-2.5">
        {error && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              <X size={12} />
            </button>
          </div>
        )}

        {voiceUiError && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
            <span>{voiceUiError}</span>
            <button type="button" onClick={() => setVoiceUiError("")}>
              <X size={12} />
            </button>
          </div>
        )}

        <VoiceStatusBanner
          errorKey={voice.errorKey}
          limitReached={voice.limitReached}
          onDismissError={voice.clearError}
        />

        {transcribing && (
          <div className="mb-2 rounded-xl bg-[#E7F1E3] px-3 py-1.5 text-xs font-medium text-[#176B3A]">
            {t("rag.transcribing")}
          </div>
        )}

        {pendingVoiceMeta && !transcribing && (
          <div className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-[#BBD8C0] bg-[#E7F1E3]/60 px-2.5 py-1.5 text-[11px] text-[#173B28]">
            <div>
              <p className="font-semibold text-[#176B3A]">
                {t("rag.reviewTranscriptTitle")}
              </p>
              <p className="text-[10px] text-[#5C7764]">
                {pendingVoiceMeta.note}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPendingVoiceMeta(null)}
              aria-label="Dismiss voice note banner"
              className="rounded p-0.5 text-[#5C7764] hover:bg-white"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {voice.activeStatus === "recording" ? (
          <VoiceRecorderActiveBar
            elapsedMs={voice.elapsedMs}
            onStop={voice.stopRecording}
            onCancel={voice.cancelRecording}
          />
        ) : (
          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={handleMicPress}
              disabled={sending || transcribing}
              aria-label={
                voice.permissionDenied
                  ? t("voice.errors.permissionDenied")
                  : t("rag.voiceButton")
              }
              title={
                !voice.isSupported
                  ? "Voice unsupported in this browser"
                  : voice.permissionDenied
                    ? t("voice.errors.permissionDenied")
                    : t("rag.voiceButton")
              }
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                !voice.isSupported || voice.permissionDenied
                  ? "border-amber-200 bg-amber-50 text-amber-700"
                  : "border-[#D5E2D7] bg-white text-[#176B3A] hover:bg-[#E7F1E3]"
              } disabled:opacity-40`}
            >
              <Mic size={17} />
            </button>

            <textarea
              ref={inputRef}
              rows={2}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                if (!e.target.value.trim()) {
                  setPendingVoiceMeta(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={t("rag.inputPlaceholder")}
              disabled={sending || transcribing}
              className="max-h-28 flex-1 resize-none rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] px-3 py-2 text-xs text-[#173B28] outline-none placeholder:text-[#8AA38F] focus:border-[#2F8F4E] focus:bg-white sm:text-sm"
            />

            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={!inputText.trim() || sending || transcribing}
              aria-label={t("rag.send")}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#2F8F4E] px-3.5 text-xs font-semibold text-white transition hover:bg-[#176B3A] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send size={15} />
              <span className="hidden sm:inline">
                {sending ? "..." : t("rag.send")}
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

      {/* Consent Handoff Modal */}
      {consentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DCE8DD] bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                  <ShieldCheck size={19} />
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#173B28]">
                    {t("rag.consentModal.title", {
                      advisor: consentTarget.advisor_title,
                    })}
                  </h3>
                  <p className="text-xs text-[#5C7764]">
                    {t("rag.consentModal.subtitle")}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConsentTarget(null)}
                className="rounded-lg p-1 text-[#718575] hover:bg-[#E7F1E3]"
              >
                <X size={17} />
              </button>
            </div>

            <div className="mt-4 space-y-2">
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
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                    consentScope === opt.value
                      ? "border-[#2F8F4E] bg-[#E7F1E3]/50"
                      : "border-[#DCE8DD] bg-[#FAFBF7]"
                  }`}
                >
                  <input
                    type="radio"
                    name="floating-consent-scope"
                    checked={consentScope === opt.value}
                    onChange={() => setConsentScope(opt.value)}
                    className="mt-0.5 accent-[#2F8F4E]"
                  />
                  <div>
                    <p className="font-semibold text-[#173B28]">{opt.title}</p>
                    <p className="mt-0.5 text-[#5C7764]">{opt.desc}</p>
                  </div>
                </label>
              ))}
            </div>

            {consentScope !== "none" && (
              <div className="mt-3">
                <label className="mb-1 block text-xs font-semibold text-[#173B28]">
                  {t("rag.consentModal.summaryLabel")}
                </label>
                <textarea
                  rows={3}
                  value={consentSummary}
                  onChange={(e) => setConsentSummary(e.target.value)}
                  className="w-full rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] px-3 py-2 text-xs text-[#173B28] outline-none focus:border-[#2F8F4E] focus:bg-white"
                />
              </div>
            )}

            {consentScope === "selected_messages" && (
              <div className="mt-3 max-h-32 overflow-y-auto space-y-1.5 rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] p-2.5">
                {messages
                  .filter((m) => m.sender === "user")
                  .map((m) => (
                    <label
                      key={m.message_id}
                      className="flex cursor-pointer items-start gap-2 text-xs text-[#173B28]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedMsgIds.includes(m.message_id)}
                        onChange={(e) =>
                          setSelectedMsgIds((prev) =>
                            e.target.checked
                              ? [...prev, m.message_id]
                              : prev.filter((id) => id !== m.message_id),
                          )
                        }
                        className="mt-0.5 accent-[#2F8F4E]"
                      />
                      <span className="line-clamp-2">{m.text}</span>
                    </label>
                  ))}
              </div>
            )}

            <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-xl border border-[#DCE8DD] bg-[#F3F7F1] p-3 text-xs text-[#173B28]">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 accent-[#2F8F4E]"
              />
              <span>{t("rag.consentModal.consentCheckbox")}</span>
            </label>

            {consentError && (
              <p className="mt-2 text-xs font-medium text-red-700">
                {consentError}
              </p>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConsentTarget(null)}
                className="rounded-xl border border-[#DCE8DD] px-4 py-2 text-xs font-semibold text-[#5C7764] hover:bg-[#FAFBF7]"
              >
                {t("rag.consentModal.cancel")}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmConnect()}
                disabled={connectingAdvisor}
                className="rounded-xl bg-[#176B3A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#12542d] disabled:opacity-50"
              >
                {connectingAdvisor
                  ? t("rag.consentModal.connecting")
                  : t("rag.consentModal.confirmButton")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Message Confirmation */}
      {deleteMsgTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE8DD] bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-[#173B28]">
              {t("rag.deleteMessageModal.title")}
            </h3>
            <p className="mt-1.5 text-xs text-[#5C7764]">
              {t("rag.deleteMessageModal.body")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteMsgTarget(null)}
                className="rounded-xl border border-[#DCE8DD] px-3 py-1.5 text-xs font-semibold text-[#5C7764]"
              >
                {t("rag.consentModal.cancel")}
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteMessage()}
                className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingItem
                  ? t("rag.deleting")
                  : t("rag.deleteConversationConfirm")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Conversation Confirmation */}
      {deleteConvoId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE8DD] bg-white p-5 shadow-2xl">
            <h3 className="text-sm font-bold text-[#173B28]">
              {t("rag.deleteConversationModal.title")}
            </h3>
            <p className="mt-1.5 text-xs text-[#5C7764]">
              {t("rag.deleteConversationModal.body")}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConvoId(null)}
                className="rounded-xl border border-[#DCE8DD] px-3 py-1.5 text-xs font-semibold text-[#5C7764]"
              >
                {t("rag.consentModal.cancel")}
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => void handleConfirmDeleteConversation()}
                className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deletingItem
                  ? t("rag.deleting")
                  : t("rag.deleteConversationConfirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
