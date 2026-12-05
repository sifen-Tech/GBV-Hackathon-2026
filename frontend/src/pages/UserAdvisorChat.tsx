import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Bot,
  Check,
  CheckCheck,
  Edit3,
  Flag,
  MessageCircle,
  MoreVertical,
  Reply,
  Send,
  Share2,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";

import QuickExit from "../components/QuickExit";
import { openRagAdvisorWidget } from "../utils/ragWidgetEvent";
import ReportChatModal, {
  type ReportTargetMessage,
} from "../components/chat/ReportChatModal";
import ShareSavedInfoModal from "../components/chat/ShareSavedInfoModal";
import {
  getSavedInformation,
  getSuggestedInformation,
  saveMessageInformation,
  type SavedInformationItem,
  type SuggestedInformationItem,
} from "../api/savedInfoApi";
import socket from "../services/socket";
import {
  formatAudioDuration,
  uploadVoiceNote,
} from "../api/voiceAudioApi";
import {
  VoiceMicButton,
  VoiceNoticeModal,
  VoicePreviewBar,
  VoiceRecorderActiveBar,
  VoiceStatusBanner,
  useVoiceComposer,
} from "../components/voice/VoiceComposerControls";
import VoiceNotePlayer from "../components/voice/VoiceNotePlayer";

import {
  clearConversationMessages,
  deleteUserConversation,
  requestAdvisor,
  getUserConversations,
  sendMessage,
  editMessage,
  deleteMessage,
  markConversationSeen,
} from "../api/conversationApi";
import {
  getAvailableAdvisors,
  type AdvisorTypeSummary,
} from "../api/advisorApi";

import type { AdvisorType, Conversation, Message } from "../api/conversationApi";

interface UserAdvisorChatProps {
  onBack?: () => void;
}

const advisorTypes: AdvisorType[] = [
  "medical",
  "legal",
  "psychological",
];

function UserAdvisorChat({ onBack }: UserAdvisorChatProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const advisorLabels: Record<AdvisorType, string> = {
    medical: t("conversation.advisor.medical"),
    legal: t("conversation.advisor.legal"),
    psychological: t("conversation.advisor.psychological"),
  };
  const advisorDescriptions: Record<AdvisorType, string> = {
    medical: t("conversation.advisor.medicalDescription"),
    legal: t("conversation.advisor.legalDescription"),
    psychological: t("conversation.advisor.psychologicalDescription"),
  };

  const [sessionId, setSessionId] = useState("");

  const [conversations, setConversations] = useState<Conversation[]>([]);

  const [conversation, setConversation] = useState<Conversation | null>(null);

  const [selectedAdvisor, setSelectedAdvisor] =
    useState<AdvisorType>("medical");

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const [messageText, setMessageText] = useState("");

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);

  const [editingText, setEditingText] = useState("");

  const [replyingTo, setReplyingTo] = useState<{
    message_id: string;
    text: string;
    sender: "user" | "advisor";
    type?: "text" | "audio";
    duration_ms?: number;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Message | null>(null);
  const [clearMenuOpen, setClearMenuOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [deleteConvoTargetId, setDeleteConvoTargetId] = useState<string | null>(
    null,
  );
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportTargetMessage, setReportTargetMessage] =
    useState<ReportTargetMessage | null>(null);
  const [savedItems, setSavedItems] = useState<SavedInformationItem[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestedInformationItem[]>(
    [],
  );
  const [dismissedSuggestions, setDismissedSuggestions] = useState<Set<string>>(
    new Set(),
  );
  const [sharePromptDismissed, setSharePromptDismissed] = useState<
    Record<string, boolean>
  >({});
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [savingMsgId, setSavingMsgId] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [deletingAction, setDeletingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [availabilitySummary, setAvailabilitySummary] = useState<
    Record<AdvisorType, AdvisorTypeSummary> | null
  >(null);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const voice = useVoiceComposer({
    ownerKey: conversation?.conversation_id || "user-no-convo",
    role: "user",
    noticeIdentity: sessionId,
    onFocusTextComposer: () => {
      window.setTimeout(() => {
        composerRef.current?.focus();
      }, 50);
    },
    onUpload: async ({ blob, mimeType, durationMs, signal }) => {
      if (!conversation || !sessionId) {
        throw new Error("No active conversation");
      }

      const data = await uploadVoiceNote({
        kind: "conversation",
        conversationId: conversation.conversation_id,
        blob,
        mimeType,
        durationMs,
        sender: "user",
        auth: { sessionId },
        replyTo: replyingTo?.message_id ?? null,
        signal,
      });

      if (data?.conversation) {
        setConversation(data.conversation);
        setConversations((previous) =>
          previous.map((item) =>
            item.conversation_id === data.conversation.conversation_id
              ? data.conversation
              : item,
          ),
        );
      }
      setReplyingTo(null);
    },
  });

  /*
   * ============================================================
   * LOAD SESSION
   * ============================================================
   */

  useEffect(() => {
    try {
      const savedSession = localStorage.getItem("safelink_session");

      if (!savedSession) {
        navigate("/");
        return;
      }

      const parsed = JSON.parse(savedSession);

      const id =
        parsed?.session_id ||
        parsed?.safelink_id ||
        parsed?.session?.session_id ||
        parsed?.session?.safelink_id ||
        "";

      if (!id) {
        navigate("/");
        return;
      }

      setSessionId(id);

      const savedAdvisor =
        localStorage.getItem(`safelink_selected_advisor_${id}`) ||
        localStorage.getItem("safelink_selected_advisor");

      if (
        savedAdvisor === "medical" ||
        savedAdvisor === "legal" ||
        savedAdvisor === "psychological"
      ) {
        setSelectedAdvisor(savedAdvisor);
      }
    } catch (error) {
      console.error("Failed to load saved session:", error);

      navigate("/");
    }
  }, [navigate]);

  /*
   * ============================================================
   * LOAD CONVERSATIONS
   * ============================================================
   */

  const loadConversations = async (
    currentSessionId: string,
    keepCurrent = true,
  ) => {
    if (!currentSessionId) return;

    try {
      const data = await getUserConversations(currentSessionId);

      setConversations(data);

      if (data.length === 0) {
        if (!keepCurrent) {
          setConversation(null);
        }

        return;
      }

      const savedAdvisor =
        localStorage.getItem(`safelink_selected_advisor_${currentSessionId}`) ||
        localStorage.getItem("safelink_selected_advisor");

      const advisorToUse =
        savedAdvisor === "medical" ||
        savedAdvisor === "legal" ||
        savedAdvisor === "psychological"
          ? savedAdvisor
          : selectedAdvisor;

      if (keepCurrent && conversation) {
        const updatedCurrent = data.find(
          (item) => item.conversation_id === conversation.conversation_id,
        );

        if (updatedCurrent) {
          setConversation(updatedCurrent);
          return;
        }
      }

      const matchingConversation = data.find(
        (item) => item.advisor_type === advisorToUse,
      );

      if (matchingConversation) {
        setConversation(matchingConversation);
        setSelectedAdvisor(matchingConversation.advisor_type);
      } else {
        setConversation(null);
      }
    } catch (error) {
      console.error("Failed to load conversations:", error);
    }
  };

  /*
   * ============================================================
   * INITIAL LOAD
   * ============================================================
   */

  useEffect(() => {
    if (!sessionId) return;

    let mounted = true;

    const initialLoad = async () => {
      setLoading(true);

      try {
        if (!mounted) return;

        await loadConversations(sessionId, false);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    initialLoad();
    getAvailableAdvisors()
      .then((res) => {
        if (mounted) setAvailabilitySummary(res.summary);
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [sessionId]);

  /*
   * ============================================================
   * POLLING
   * ============================================================
   */

  useEffect(() => {
    if (!sessionId) return;

    const interval = window.setInterval(async () => {
      try {
        const data = await getUserConversations(sessionId);

        setConversations(data);

        if (!conversation) return;

        const updatedConversation = data.find(
          (item) => item.conversation_id === conversation.conversation_id,
        );

        if (updatedConversation) {
          setConversation(updatedConversation);
        }
      } catch (error) {
        console.error("Conversation polling failed:", error);
      }
    }, 3000);

    return () => {
      window.clearInterval(interval);
    };
  }, [sessionId, conversation?.conversation_id]);

  /*
   * ============================================================
   * LIVE SOCKET.IO UPDATES
   * ============================================================
   */

  useEffect(() => {
    if (!sessionId) return;

    const joinRooms = () => {
      socket.emit("join_session", sessionId);
      if (conversation?.conversation_id) {
        socket.emit("advisor_user_join", {
          conversation_id: conversation.conversation_id,
        });
      }
    };

    if (socket.connected) {
      joinRooms();
    } else {
      socket.connect();
    }

    const handleNewMessage = (payload: {
      conversation_id?: string;
      message?: Message;
    }) => {
      if (!payload?.conversation_id || !payload?.message) return;

      setConversations((prev) =>
        prev.map((item) => {
          if (item.conversation_id !== payload.conversation_id) return item;
          if (
            item.messages.some(
              (m) => m.message_id === payload.message!.message_id,
            )
          ) {
            return item;
          }
          return {
            ...item,
            messages: [...item.messages, payload.message!],
          };
        }),
      );

      setConversation((prev) => {
        if (!prev || prev.conversation_id !== payload.conversation_id) {
          return prev;
        }
        if (
          prev.messages.some(
            (m) => m.message_id === payload.message!.message_id,
          )
        ) {
          return prev;
        }
        return {
          ...prev,
          messages: [...prev.messages, payload.message!],
        };
      });
    };

    const handleDeletedForEveryone = (payload: {
      conversation_id?: string;
      message_id?: string;
    }) => {
      if (!payload?.conversation_id || !payload?.message_id) return;

      const applyDelete = (convo: Conversation): Conversation => ({
        ...convo,
        messages: convo.messages.filter(
          (msg) => msg.message_id !== payload.message_id,
        ),
      });

      setConversations((prev) =>
        prev.map((c) =>
          c.conversation_id === payload.conversation_id ? applyDelete(c) : c,
        ),
      );
      setConversation((prev) =>
        prev && prev.conversation_id === payload.conversation_id
          ? applyDelete(prev)
          : prev,
      );
    };

    const handleCleared = (payload: { conversation_id?: string }) => {
      if (!payload?.conversation_id) return;

      const applyClear = (convo: Conversation): Conversation => ({
        ...convo,
        messages: [],
      });

      setConversations((prev) =>
        prev.map((c) =>
          c.conversation_id === payload.conversation_id ? applyClear(c) : c,
        ),
      );
      setConversation((prev) =>
        prev && prev.conversation_id === payload.conversation_id
          ? applyClear(prev)
          : prev,
      );
    };

    const handleConversationDeleted = (payload: {
      conversation_id?: string;
    }) => {
      if (!payload?.conversation_id) return;
      setConversations((prev) =>
        prev.filter((c) => c.conversation_id !== payload.conversation_id),
      );
      setConversation((prev) =>
        prev?.conversation_id === payload.conversation_id ? null : prev,
      );
    };

    socket.on("connect", joinRooms);
    socket.on("new_message", handleNewMessage);
    socket.on("message_deleted_for_everyone", handleDeletedForEveryone);
    socket.on("conversation_cleared", handleCleared);
    socket.on("conversation_deleted", handleConversationDeleted);

    return () => {
      socket.off("connect", joinRooms);
      socket.off("new_message", handleNewMessage);
      socket.off("message_deleted_for_everyone", handleDeletedForEveryone);
      socket.off("conversation_cleared", handleCleared);
      socket.off("conversation_deleted", handleConversationDeleted);
    };
  }, [sessionId, conversation?.conversation_id]);

  /*
   * ============================================================
   * MARK ADVISOR MESSAGES AS SEEN
   * ============================================================
   */

  useEffect(() => {
    if (!conversation) return;

    const hasUnreadMessages = conversation.messages.some(
      (message) =>
        message.sender === "advisor" && !message.deleted && !message.seen_at,
    );

    if (!hasUnreadMessages) return;

    markConversationSeen(conversation.conversation_id)
      .then((updatedConversation) => {
        setConversation(updatedConversation);

        setConversations((previous) =>
          previous.map((item) =>
            item.conversation_id === updatedConversation.conversation_id
              ? updatedConversation
              : item,
          ),
        );
      })
      .catch((error) => {
        console.error("Failed to mark conversation as seen:", error);
      });
  }, [conversation?.conversation_id, conversation?.messages]);

  /*
   * ============================================================
   * SELECT ADVISOR
   * ============================================================
   */

  const handleSelectAdvisor = async (advisorType: AdvisorType) => {
    setSelectedAdvisor(advisorType);

    localStorage.setItem("safelink_selected_advisor", advisorType);

    setEditingMessageId(null);
    setEditingText("");
    setReplyingTo(null);

    const existingConversation = conversations.find(
      (item) => item.advisor_type === advisorType,
    );

    if (existingConversation) {
      setConversation(existingConversation);
      setMobileSidebarOpen(false);
      return;
    }

    if (!sessionId) return;

    try {
      setLoading(true);
      setActionError(null);

      const newConversation = await requestAdvisor(advisorType);

      setConversation(newConversation);

      setConversations((previous) => {
        const exists = previous.some(
          (item) => item.conversation_id === newConversation.conversation_id,
        );

        if (exists) {
          return previous.map((item) =>
            item.conversation_id === newConversation.conversation_id
              ? newConversation
              : item,
          );
        }

        return [...previous, newConversation];
      });

      setMobileSidebarOpen(false);
    } catch (error) {
      console.error("Failed to select advisor:", error);
      setActionError(
        error instanceof Error
          ? error.message
          : t("conversation.requestFailed", {
              defaultValue: "No advisor is currently available for this specialty.",
            }),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    async function loadSavedAndSuggestions() {
      try {
        const [saved, suggested] = await Promise.all([
          getSavedInformation(),
          getSuggestedInformation({
            target_advisor_type: conversation?.advisor_type,
          }),
        ]);
        if (cancelled) return;
        setSavedItems(saved);
        setSuggestions(suggested.filter((s) => !s.already_saved));
      } catch {
        // Non-blocking: ignore if session is not ready yet
      }
    }
    void loadSavedAndSuggestions();
    return () => {
      cancelled = true;
    };
  }, [
    sessionId,
    conversation?.conversation_id,
    conversation?.advisor_type,
    conversation?.messages.length,
  ]);

  const savedMessageIds = new Set(
    savedItems
      .map((item) => item.original_message_id)
      .filter((id): id is string => Boolean(id)),
  );

  const handleSaveMessage = async (msg: Message) => {
    if (!conversation || !msg.message_id || msg.type === "audio" || msg.deleted) {
      return;
    }
    try {
      setSavingMsgId(msg.message_id);
      setActionError(null);
      const saved = await saveMessageInformation({
        source_conversation_id: conversation.conversation_id,
        original_message_id: msg.message_id,
        saved_content: msg.text,
      });
      setSavedItems((prev) => {
        const idx = prev.findIndex(
          (item) => item.saved_info_id === saved.saved_info_id,
        );
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });
      setSuggestions((prev) =>
        prev.filter((s) => s.message_id !== msg.message_id),
      );
      setSaveNotice("Message saved to your private Saved Information list.");
      window.setTimeout(() => setSaveNotice(null), 3500);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to save message right now.",
      );
    } finally {
      setSavingMsgId(null);
    }
  };

  /*
   * ============================================================
   * REPLY
   * ============================================================
   */

  const handleReply = (message: Message) => {
    setEditingMessageId(null);
    setEditingText("");

    setReplyingTo({
      message_id: message.message_id,
      text: message.text,
      sender: message.sender,
      type: message.type,
      duration_ms: message.audio?.duration_ms,
    });

    window.setTimeout(() => {
      composerRef.current?.focus();
    }, 50);
  };

  const cancelReply = () => {
    setReplyingTo(null);
    composerRef.current?.focus();
  };

  /*
   * ============================================================
   * SEND MESSAGE
   * ============================================================
   */

  const handleSendMessage = async () => {
    const text = messageText.trim();

    if (!text || !conversation || sending) {
      return;
    }

    try {
      setSending(true);

      const updatedConversation = await sendMessage(
        conversation.conversation_id,
        text,
        false,
        replyingTo?.message_id ?? null,
      );

      setConversation(updatedConversation);

      setConversations((previous) =>
        previous.map((item) =>
          item.conversation_id === updatedConversation.conversation_id
            ? updatedConversation
            : item,
        ),
      );

      setMessageText("");
      setReplyingTo(null);
    } catch (error) {
      console.error("Failed to send message:", error);
    } finally {
      setSending(false);
    }
  };

  /*
   * ============================================================
   * ENTER TO SEND
   * ============================================================
   */

  const handleComposerKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSendMessage();
    }
  };

  /*
   * ============================================================
   * EDIT MESSAGE
   * ============================================================
   */

  const startEditing = (messageId: string, text: string) => {
    setReplyingTo(null);
    setEditingMessageId(messageId);
    setEditingText(text);
  };

  const cancelEditing = () => {
    setEditingMessageId(null);
    setEditingText("");
  };

  const handleSaveEdit = async () => {
    if (!conversation || !editingMessageId || !editingText.trim()) {
      return;
    }

    try {
      const updatedConversation = await editMessage(
        conversation.conversation_id,
        editingMessageId,
        editingText.trim(),
      );

      setConversation(updatedConversation);

      setConversations((previous) =>
        previous.map((item) =>
          item.conversation_id === updatedConversation.conversation_id
            ? updatedConversation
            : item,
        ),
      );

      setEditingMessageId(null);
      setEditingText("");
    } catch (error) {
      console.error("Failed to edit message:", error);
    }
  };

  /*
   * ============================================================
   * DELETE MESSAGE & CLEAR CHAT
   * ============================================================
   */

  const confirmDeleteMessage = async (deleteType: "me" | "everyone") => {
    if (!conversation || !deleteTarget || deletingAction) return;

    try {
      setDeletingAction(true);
      setActionError(null);

      const updatedConversation = await deleteMessage(
        conversation.conversation_id,
        deleteTarget.message_id,
        {
          deleteType,
          sender: "user",
          sessionId,
        },
      );

      setConversation(updatedConversation);

      setConversations((previous) =>
        previous.map((item) =>
          item.conversation_id === updatedConversation.conversation_id
            ? updatedConversation
            : item,
        ),
      );

      if (replyingTo?.message_id === deleteTarget.message_id) {
        setReplyingTo(null);
      }

      if (editingMessageId === deleteTarget.message_id) {
        setEditingMessageId(null);
        setEditingText("");
      }

      setDeleteTarget(null);
    } catch (error) {
      console.error("Failed to delete message:", error);
      setActionError(t("voice.errors.deleteFailed"));
    } finally {
      setDeletingAction(false);
    }
  };

  const confirmClearChat = async (deleteType: "me" | "everyone") => {
    if (!conversation || deletingAction) return;

    try {
      setDeletingAction(true);
      setActionError(null);

      const updatedConversation = await clearConversationMessages(
        conversation.conversation_id,
        {
          deleteType,
          sender: "user",
          sessionId,
        },
      );

      setConversation(updatedConversation);
      setConversations((previous) =>
        previous.map((item) =>
          item.conversation_id === updatedConversation.conversation_id
            ? updatedConversation
            : item,
        ),
      );

      setReplyingTo(null);
      setEditingMessageId(null);
      setEditingText("");
      setClearModalOpen(false);
    } catch (error) {
      console.error("Failed to clear chat:", error);
      setActionError(t("voice.errors.deleteFailed"));
    } finally {
      setDeletingAction(false);
    }
  };

  const confirmDeleteConversation = async () => {
    if (!deleteConvoTargetId || deletingAction) return;

    try {
      setDeletingAction(true);
      setActionError(null);

      await deleteUserConversation(deleteConvoTargetId);

      setConversations((previous) =>
        previous.filter(
          (item) => item.conversation_id !== deleteConvoTargetId,
        ),
      );
      if (conversation?.conversation_id === deleteConvoTargetId) {
        setConversation(null);
      }

      setReplyingTo(null);
      setEditingMessageId(null);
      setEditingText("");
      setDeleteConvoTargetId(null);
    } catch (error) {
      console.error("Failed to delete conversation:", error);
      setActionError(t("voice.errors.deleteFailed"));
    } finally {
      setDeletingAction(false);
    }
  };

  /*
   * ============================================================
   * BACK
   * ============================================================
   */

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }

    navigate("/user/dashboard");
  };

  /*
   * ============================================================
   * AUTO SCROLL
   * ============================================================
   */

  useEffect(() => {
    const container = messagesContainerRef.current;

    if (!container) return;

    container.scrollTop = container.scrollHeight;
  }, [conversation?.conversation_id]);

  /*
   * ============================================================
   * UNREAD COUNT
   * ============================================================
   */

  const getUnreadCount = (item: Conversation) => {
    return item.messages.filter(
      (message) =>
        message.sender === "advisor" && !message.deleted && !message.seen_at,
    ).length;
  };

  /*
   * ============================================================
   * GET REPLIED MESSAGE
   * ============================================================
   */

  const getRepliedMessage = (replyTo: string | null | undefined) => {
    if (!replyTo || !conversation) {
      return null;
    }

    return (
      conversation.messages.find((message) => message.message_id === replyTo) ||
      null
    );
  };

  /*
   * ============================================================
   * LOADING SCREEN
   * ============================================================
   */

  if (loading && !conversation && conversations.length === 0) {
    return (
      <div className="h-[100dvh] min-h-screen bg-[#FAFBF7] flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 rounded-full border-4 border-[#E7F1E3] border-t-[#2F8F4E] animate-spin mx-auto" />

          <p className="mt-4 text-sm text-[#176B3A]">
            {t("conversation.loadingAdvisors")}
          </p>
        </div>
      </div>
    );
  }

  /*
   * ============================================================
   * MAIN LAYOUT
   * ============================================================
   */

  return (
    <div className="h-[100dvh] min-h-screen bg-[#FAFBF7] flex overflow-hidden text-[#173B28]">
      {/* ======================================================
          MOBILE OVERLAY
          ====================================================== */}

      {mobileSidebarOpen && (
        <button
          type="button"
          aria-label={t("conversation.closeAdvisorMenu")}
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/20 lg:hidden"
        />
      )}

      {/* ======================================================
          SIDEBAR
          ====================================================== */}

      <aside
        className={`
          fixed
          lg:relative
          z-40
          lg:z-auto
          left-0
          top-0
          h-[100dvh]
          w-[280px]
          sm:w-[300px]
          shrink-0
          bg-white
          border-r
          border-[#DCE8DD]
          flex
          flex-col
          overflow-hidden
          transition-transform
          duration-200
          ${
            mobileSidebarOpen
              ? "translate-x-0"
              : "-translate-x-full lg:translate-x-0"
          }
        `}
      >
        {/* Sidebar top */}
        <div className="shrink-0 h-[72px] px-5 flex items-center justify-between border-b border-[#DCE8DD]">
          <button
            type="button"
            onClick={handleBack}
            className="flex items-center gap-2 text-[#176B3A] hover:text-[#2F8F4E] transition"
          >
            <ArrowLeft size={19} />

            <span className="font-semibold text-sm">{t("common.back")}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-[#176B3A] hover:bg-[#E7F1E3]"
          >
            <X size={20} />
          </button>
        </div>

        {/* Advisor list */}
        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-5">
          <div className="px-2 mb-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2F8F4E]">
              {t("conversation.advisors")}
            </p>

            <p className="mt-1 text-xs text-[#6B7C70]">
              {t("conversation.chooseAdvisorToTalk")}
            </p>
          </div>

          <div className="space-y-1.5">
            {advisorTypes.map((advisorType) => {
              const isSelected = selectedAdvisor === advisorType;

              const currentConversation = conversations.find(
                (item) => item.advisor_type === advisorType,
              );

              const unreadCount = currentConversation
                ? getUnreadCount(currentConversation)
                : 0;

              return (
                <button
                  key={advisorType}
                  type="button"
                  onClick={() => handleSelectAdvisor(advisorType)}
                  className={`
                      w-full
                      text-left
                      rounded-xl
                      px-3.5
                      py-3
                      border
                      transition
                      ${
                        isSelected
                          ? "bg-[#E7F1E3] border-[#BBD8C0]"
                          : "bg-white border-transparent hover:bg-[#F3F7F1] hover:border-[#DCE8DD]"
                      }
                    `}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`
                          w-10
                          h-10
                          shrink-0
                          rounded-full
                          flex
                          items-center
                          justify-center
                          ${
                            isSelected
                              ? "bg-[#2F8F4E] text-white"
                              : "bg-[#E7F1E3] text-[#176B3A]"
                          }
                        `}
                    >
                      <UserRound size={18} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`
                              text-sm
                              font-semibold
                              truncate
                              ${
                                isSelected ? "text-[#176B3A]" : "text-[#173B28]"
                              }
                            `}
                        >
                          {advisorLabels[advisorType]}
                        </p>

                        {unreadCount > 0 && (
                          <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#2F8F4E] text-white text-[10px] font-bold flex items-center justify-center">
                            {unreadCount > 9 ? "9+" : unreadCount}
                          </span>
                        )}
                      </div>

                      <p className="mt-1 text-xs leading-4 text-[#6B7C70] line-clamp-2">
                        {(() => {
                          const msgs = currentConversation?.messages ?? [];
                          const last = msgs[msgs.length - 1];
                          if (!last) return advisorDescriptions[advisorType];
                          if (last.deleted) return t("conversation.messageDeleted");
                          if (last.type === "audio") {
                            return t("voice.lastMessageWithDuration", {
                              duration: formatAudioDuration(last.audio?.duration_ms),
                            });
                          }
                          return last.text || advisorDescriptions[advisorType];
                        })()}
                      </p>

                      {currentConversation && (
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#2F8F4E]" />

                            <span className="text-[10px] text-[#6B7C70]">
                              {t("conversation.active")}
                            </span>
                          </div>

                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConvoTargetId(
                                currentConversation.conversation_id,
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                setDeleteConvoTargetId(
                                  currentConversation.conversation_id,
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={10} />
                            <span>{t("conversation.delete")}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sidebar bottom */}
        <div className="shrink-0 space-y-2.5 border-t border-[#DCE8DD] p-4">
          <button
            type="button"
            onClick={() => openRagAdvisorWidget()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#2F8F4E]/30 bg-[#E7F1E3] px-3 py-2.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#d8ead3]"
          >
            <Bot size={15} />
            <span>{t("rag.returnToRag")}</span>
          </button>

          <div className="rounded-xl bg-[#F3F7F1] border border-[#E7F1E3] p-3">
            <div className="flex items-start gap-2">
              <MessageCircle
                size={16}
                className="mt-0.5 text-[#2F8F4E] shrink-0"
              />

              <p className="text-[11px] leading-4 text-[#53685A]">
                {t("conversation.privateChooseAdvisor")}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* ======================================================
          CHAT
          ====================================================== */}

      <section className="flex-1 min-w-0 h-[100dvh] flex flex-col overflow-hidden">
        {/* ====================================================
            CHAT HEADER
            ==================================================== */}

        <header className="shrink-0 h-[64px] sm:h-[72px] bg-white border-b border-[#DCE8DD] px-3 sm:px-5 pr-32 sm:pr-40 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile menu */}
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center bg-[#E7F1E3] text-[#176B3A] hover:bg-[#DCECD9]"
            >
              <MessageCircle size={19} />
            </button>

            <div className="w-10 h-10 rounded-full bg-[#E7F1E3] text-[#176B3A] flex items-center justify-center shrink-0">
              <UserRound size={19} />
            </div>

            <div className="min-w-0">
              <h1 className="font-semibold text-[#173B28] text-sm sm:text-base truncate">
                {advisorLabels[selectedAdvisor]}
              </h1>

              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2F8F4E]" />

                <span className="text-[11px] sm:text-xs text-[#6B7C70]">
                  {t("conversation.privateConversation")}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openRagAdvisorWidget()}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] px-3 py-1.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
          >
            <Bot size={14} />
            <span>{t("rag.returnToRag")}</span>
          </button>

          {conversation && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] px-2.5 py-1.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#d8e8d3]"
                aria-label="Share saved information"
                title="Share saved information from another advisor"
              >
                <Share2 size={14} />
                <span className="hidden md:inline">Share Saved Info</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setReportTargetMessage(null);
                  setReportModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                aria-label="Report advisor"
              >
                <Flag size={14} />
                <span className="hidden sm:inline">Report</span>
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setClearMenuOpen((prev) => !prev)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#173B28] transition hover:bg-[#F3F7F1]"
                  aria-label={t("conversation.moreOptions")}
                >
                  <MoreVertical size={18} />
                </button>

                {clearMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setClearMenuOpen(false)}
                    />
                    <div className="absolute right-0 top-11 z-40 w-52 overflow-hidden rounded-xl border border-[#DCE8DD] bg-white shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setClearMenuOpen(false);
                          setShareModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-[#176B3A] transition hover:bg-[#F3F7F1]"
                      >
                        <Share2 size={14} />
                        <span>Share saved information</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setClearMenuOpen(false);
                          navigate("/user/saved-info");
                        }}
                        className="flex w-full items-center gap-2 border-t border-[#EEF4EB] px-3.5 py-2.5 text-left text-xs font-medium text-[#173B28] transition hover:bg-[#F3F7F1]"
                      >
                        <Bookmark size={14} className="text-[#176B3A]" />
                        <span>Manage saved information</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setClearMenuOpen(false);
                          setReportTargetMessage(null);
                          setReportModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 border-t border-[#EEF4EB] px-3.5 py-2.5 text-left text-xs font-medium text-red-600 transition hover:bg-red-50"
                      >
                        <Flag size={14} />
                        <span>Report advisor</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setClearMenuOpen(false);
                          setClearModalOpen(true);
                        }}
                        className="flex w-full items-center gap-2 border-t border-[#EEF4EB] px-3.5 py-2.5 text-left text-xs font-medium text-[#173B28] transition hover:bg-[#F3F7F1]"
                      >
                        <Trash2 size={14} className="text-[#6B7C70]" />
                        <span>{t("voice.clearChat")}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setClearMenuOpen(false);
                          setDeleteConvoTargetId(conversation.conversation_id);
                        }}
                        className="flex w-full items-center gap-2 border-t border-[#EEF4EB] px-3.5 py-2.5 text-left text-xs font-medium text-red-600 transition hover:bg-red-50"
                      >
                        <Trash2 size={14} />
                        <span>
                          {t("advisorMessages.deleteConversation", {
                            defaultValue: "Delete conversation",
                          })}
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <QuickExit />
        </header>

        {/* ====================================================
            NO CONVERSATION
            ==================================================== */}

        {!conversation ? (
          <main className="flex-1 min-h-0 overflow-y-auto bg-[#FAFBF7] px-4 py-8 sm:px-6">
            <div className="w-full max-w-2xl mx-auto min-h-full flex items-center justify-center">
              <div className="text-center max-w-md">
                <div className="w-16 h-16 rounded-2xl bg-[#E7F1E3] text-[#2F8F4E] flex items-center justify-center mx-auto">
                  <MessageCircle size={28} />
                </div>

                <h2 className="mt-5 text-xl font-semibold text-[#173B28]">
                  {t("conversation.chooseAdvisor")}
                </h2>

                <p className="mt-2 text-sm leading-6 text-[#66786B]">
                  {t("conversation.selectAdvisorFromSidebar")}
                </p>

                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {advisorTypes.map((advisorType) => {
                    const summary = availabilitySummary?.[advisorType];
                    return (
                      <button
                        key={advisorType}
                        type="button"
                        onClick={() => handleSelectAdvisor(advisorType)}
                        className="text-left p-3 rounded-xl bg-white border border-[#DCE8DD] hover:border-[#BBD8C0] hover:bg-[#F3F7F1] transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#173B28]">
                            {advisorLabels[advisorType]}
                          </p>
                          {summary && (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                summary.active_count > 0
                                  ? "bg-[#E7F1E3] text-[#176B3A]"
                                  : "bg-gray-100 text-gray-600"
                              }`}
                            >
                              {summary.active_count > 0
                                ? t("dashboard.advisorActiveShort", {
                                    count: summary.active_count,
                                    defaultValue: "{{count}} active",
                                  })
                                : t("dashboard.advisorUnavailableShort", {
                                    defaultValue: "Unavailable",
                                  })}
                            </span>
                          )}
                        </div>

                        <p className="mt-1 text-xs text-[#6B7C70]">
                          {advisorDescriptions[advisorType]}
                          {summary?.sample_advisor_name
                            ? ` • ${summary.sample_advisor_name}`
                            : ""}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {actionError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-xs font-medium text-amber-900"
                  >
                    {actionError}
                  </div>
                )}
              </div>
            </div>
          </main>
        ) : (
          <>
            {/* ==================================================
                MESSAGE AREA
                ================================================== */}

            <main
              ref={messagesContainerRef}
              className="
                relative
                flex-1
                min-h-0
                overflow-y-auto
                overscroll-contain
                bg-[#FAFBF7]
                px-2.5
                sm:px-4
                md:px-6
                py-3
                sm:py-5
              "
            >
              <div className="w-full max-w-4xl mx-auto">
                {/* Conversation label */}
                <div className="flex flex-col items-center gap-2 mb-5">
                  <div className="rounded-full bg-[#E7F1E3] border border-[#DCE8DD] px-3 py-1.5">
                    <p className="text-[10px] sm:text-xs text-[#176B3A]">
                      {t("conversation.yourConversationWith", {
                        advisor: advisorLabels[selectedAdvisor],
                      })}
                    </p>
                  </div>
                  {conversation.rag_handoff?.consent_given && (
                    <div className="rounded-full bg-white border border-[#DCE8DD] px-3 py-1 text-[11px] text-[#53685A]">
                      {t("rag.sharedContextBanner")} ({conversation.rag_handoff.consent_scope})
                    </div>
                  )}
                </div>

                {saveNotice && (
                  <div className="mb-3 flex items-center justify-between rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] px-3.5 py-2 text-xs font-medium text-[#176B3A]">
                    <span>{saveNotice}</span>
                    <button
                      type="button"
                      onClick={() => navigate("/user/saved-info")}
                      className="underline font-semibold"
                    >
                      View Saved Info
                    </button>
                  </div>
                )}

                {/* Consent-based Share Saved Information prompt when opening another advisor */}
                {!sharePromptDismissed[conversation.conversation_id] &&
                  (!conversation.shared_advisor_contexts ||
                    conversation.shared_advisor_contexts.length === 0) &&
                  (savedItems.some(
                    (item) =>
                      item.source_conversation_id !==
                      conversation.conversation_id,
                  ) ||
                    suggestions.some(
                      (s) =>
                        s.source_conversation_id !==
                        conversation.conversation_id,
                    )) && (
                    <div className="mb-4 rounded-2xl border border-[#C8DDC2] bg-white p-4 shadow-sm">
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E7F1E3] text-[#176B3A]">
                          <Share2 size={17} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[#173B28]">
                            Share saved information from another advisor?
                          </p>
                          <p className="mt-1 text-xs leading-5 text-[#55705D]">
                            You can select specific details you saved earlier
                            without sharing your full previous conversation, or
                            continue privately without sharing anything.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setShareModalOpen(true)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#176B3A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#12552E]"
                            >
                              <Share2 size={13} />
                              <span>Share saved information</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setSharePromptDismissed((prev) => ({
                                  ...prev,
                                  [conversation.conversation_id]: true,
                                }))
                              }
                              className="rounded-xl border border-[#DCE8DD] bg-[#FAFBF7] px-3.5 py-2 text-xs font-medium text-[#173B28] transition hover:bg-[#F3F7F1]"
                            >
                              Continue without sharing
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                {/* Non-diagnostic Smart Suggestions for the active conversation */}
                {(() => {
                  const convoSuggestions = suggestions.filter(
                    (s) =>
                      s.source_conversation_id ===
                        conversation.conversation_id &&
                      !dismissedSuggestions.has(s.message_id),
                  );
                  if (convoSuggestions.length === 0) return null;
                  const topSuggestion = convoSuggestions[0];
                  return (
                    <div className="mb-4 rounded-2xl border border-[#DCE8DD] bg-white p-3.5 text-xs">
                      <div className="flex items-start gap-2.5">
                        <Sparkles
                          size={15}
                          className="mt-0.5 shrink-0 text-[#176B3A]"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#173B28]">
                            Suggested detail to save for future support (optional)
                          </p>
                          <p className="mt-1 line-clamp-2 text-[#43614E]">
                            “{topSuggestion.suggested_text}”
                          </p>
                          <p className="mt-1 text-[11px] text-[#6B7C70]">
                            {topSuggestion.reason}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void saveMessageInformation({
                                  source_conversation_id:
                                    topSuggestion.source_conversation_id,
                                  original_message_id:
                                    topSuggestion.message_id,
                                  saved_content: topSuggestion.suggested_text,
                                  suggestion_tags:
                                    topSuggestion.suggestion_tags,
                                }).then((saved) => {
                                  setSavedItems((prev) => [saved, ...prev]);
                                  setSuggestions((prev) =>
                                    prev.filter(
                                      (s) =>
                                        s.message_id !==
                                        topSuggestion.message_id,
                                    ),
                                  );
                                  setSaveNotice(
                                    "Suggested detail saved. Nothing is shared until you confirm.",
                                  );
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-[#E7F1E3] px-2.5 py-1 font-semibold text-[#176B3A] hover:bg-[#d8e8d3]"
                            >
                              <Bookmark size={12} />
                              <span>Save detail</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDismissedSuggestions((prev) =>
                                  new Set(prev).add(topSuggestion.message_id),
                                )
                              }
                              className="rounded-lg px-2.5 py-1 text-[#6B7C70] hover:bg-[#F3F7F1]"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* No messages */}
                {conversation.messages.length === 0 ? (
                  <div className="py-20 text-center">
                    <div className="w-14 h-14 rounded-full bg-[#E7F1E3] text-[#2F8F4E] flex items-center justify-center mx-auto">
                      <MessageCircle size={24} />
                    </div>

                    <h2 className="mt-4 text-base font-semibold text-[#173B28]">
                      {t("conversation.startConversation")}
                    </h2>

                    <p className="mt-1 text-sm text-[#6B7C70]">
                      {t("conversation.sendFirstMessage")}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* ==================================================
                        MESSAGES
                        ================================================== */}

                    {conversation.messages
                      .filter((item) => !item.deleted_for_user)
                      .map((item) => {
                      /*
                       * ----------------------------------------------
                       * DELETED MESSAGE
                       * ----------------------------------------------
                       */

                      if (item.deleted) {
                        return (
                          <div
                            key={item.message_id}
                            className={`flex w-full ${
                              item.sender === "user"
                                ? "justify-end"
                                : "justify-start"
                            }`}
                          >
                            <div className="max-w-[85%] rounded-2xl px-4 py-2.5 bg-[#F3F7F1] border border-[#DCE8DD]">
                              <p className="text-xs italic text-[#7A897E]">
                                {t("conversation.messageDeleted")}
                              </p>
                            </div>
                          </div>
                        );
                      }

                      const isUser = item.sender === "user";
                      const isAudio = item.type === "audio";

                      const repliedMessage = getRepliedMessage(item.reply_to);

                      const isEditing = editingMessageId === item.message_id;

                      /*
                       * ----------------------------------------------
                       * MESSAGE ROW
                       *
                       * USER    -> RIGHT
                       * ADVISOR -> LEFT
                       * ----------------------------------------------
                       */

                      return (
                        <div
                          key={item.message_id}
                          className={`
                              flex
                              w-full
                              ${isUser ? "justify-end" : "justify-start"}
                            `}
                        >
                          <div
                            className={`
                                group
                                flex
                                flex-col
                                max-w-[85%]
                                sm:max-w-[70%]
                                md:max-w-[60%]
                                ${isUser ? "items-end" : "items-start"}
                              `}
                          >
                            {/* ========================================
                                  TELEGRAM REPLY PREVIEW
                                  ======================================== */}

                            {item.reply_to && (
                              <div
                                className={`
                                    mb-1
                                    w-full
                                    rounded-xl
                                    overflow-hidden
                                    border
                                    ${
                                      isUser
                                        ? "bg-[#DCECD9] border-[#C5DCC8]"
                                        : "bg-white border-[#DCE8DD]"
                                    }
                                  `}
                              >
                                <div className="flex">
                                  {/* Green Telegram-like reply line */}
                                  <div className="w-1 bg-[#2F8F4E] shrink-0" />

                                  <div className="px-3 py-2 min-w-0">
                                    <p className="text-[11px] font-semibold text-[#2F8F4E]">
                                      {repliedMessage?.sender === "user"
                                        ? "You"
                                        : repliedMessage?.sender === "advisor"
                                          ? advisorLabels[selectedAdvisor]
                                          : t("conversation.originalMessage")}
                                    </p>

                                    <p className="mt-0.5 text-[11px] text-[#65766A] truncate">
                                      {repliedMessage?.deleted
                                        ? t("conversation.messageDeleted")
                                        : repliedMessage?.type === "audio"
                                          ? t("voice.lastMessageWithDuration", {
                                              duration: formatAudioDuration(
                                                repliedMessage.audio?.duration_ms,
                                              ),
                                            })
                                          : repliedMessage?.text ||
                                            t("conversation.originalMessageUnavailable")}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* ========================================
                                  MESSAGE BUBBLE
                                  ======================================== */}

                            <div
                              className={`
                                  relative
                                  rounded-2xl
                                  px-3.5
                                  py-2
                                  sm:px-4
                                  sm:py-2.5
                                  shadow-sm
                                  ${
                                    isUser
                                      ? "bg-[#E7F1E3] text-[#173B28] rounded-br-md"
                                      : "bg-white text-[#173B28] border border-[#DCE8DD] rounded-bl-md"
                                  }
                                `}
                            >
                              {/* EDIT MODE */}
                              {isEditing ? (
                                <div className="min-w-[240px] sm:min-w-[320px]">
                                  <textarea
                                    value={editingText}
                                    onChange={(event) =>
                                      setEditingText(event.target.value)
                                    }
                                    className="
                                        w-full
                                        min-h-[90px]
                                        resize-none
                                        rounded-xl
                                        border
                                        border-[#C8D9CB]
                                        bg-white
                                        px-3
                                        py-2.5
                                        text-sm
                                        text-[#173B28]
                                        outline-none
                                        focus:border-[#2F8F4E]
                                        focus:ring-2
                                        focus:ring-[#E7F1E3]
                                      "
                                  />

                                  <div className="mt-2 flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={cancelEditing}
                                      className="
                                          px-3
                                          py-1.5
                                          rounded-lg
                                          text-xs
                                          font-medium
                                          text-[#607267]
                                          hover:bg-[#F3F7F1]
                                        "
                                    >
                                      {t("conversation.cancel")}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={handleSaveEdit}
                                      className="
                                          px-3
                                          py-1.5
                                          rounded-lg
                                          text-xs
                                          font-semibold
                                          bg-[#2F8F4E]
                                          text-white
                                          hover:bg-[#176B3A]
                                        "
                                    >
                                      {t("conversation.save")}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  {isAudio ? (
                                    <VoiceNotePlayer
                                      conversationKind="conversation"
                                      conversationId={conversation.conversation_id}
                                      messageId={item.message_id}
                                      durationMs={item.audio?.duration_ms}
                                      auth={{ sessionId }}
                                      tone="light"
                                    />
                                  ) : (
                                    <p className="whitespace-pre-wrap break-words text-sm leading-5">
                                      {item.text}
                                    </p>
                                  )}

                                  {/* MESSAGE INFO */}

                                  <div
                                    className={`
                                        mt-1
                                        flex
                                        items-center
                                        justify-end
                                        gap-1
                                        ${
                                          isUser
                                            ? "text-[#5D8067]"
                                            : "text-[#87938A]"
                                        }
                                      `}
                                  >
                                    {item.edited && (
                                      <span className="text-[9px]">
                                        {t("conversation.edited")}
                                      </span>
                                    )}

                                    <span className="text-[9px]">
                                      {new Date(
                                        item.timestamp,
                                      ).toLocaleTimeString([], {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </span>

                                    {/* SENT / SEEN */}
                                    {isUser &&
                                      (item.seen_at ? (
                                        <CheckCheck
                                          size={14}
                                          className="text-[#2F8F4E]"
                                        />
                                      ) : (
                                        <Check
                                          size={14}
                                          className="text-[#6B8571]"
                                        />
                                      ))}
                                  </div>
                                </>
                              )}
                            </div>

                            {/* ========================================
                                  ACTIONS
                                  ======================================== */}

                            {!isEditing && (
                              <div
                                className={`
                                    mt-1
                                    flex
                                    items-center
                                    gap-1
                                    opacity-85
                                    sm:opacity-75
                                    sm:group-hover:opacity-100
                                    transition
                                    ${isUser ? "justify-end" : "justify-start"}
                                  `}
                              >
                                {/* Reply */}
                                <button
                                  type="button"
                                  onClick={() => handleReply(item)}
                                  className="
                                      inline-flex
                                      items-center
                                      gap-1
                                      px-2
                                      py-1
                                      rounded-md
                                      text-[10px]
                                      font-medium
                                      text-[#176B3A]
                                      hover:bg-[#E7F1E3]
                                    "
                                >
                                  <Reply size={11} />
                                  {t("conversation.reply")}
                                </button>

                                {/* Edit (text messages only) */}
                                {isUser && !isAudio && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      startEditing(
                                        item.message_id!,
                                        item.text,
                                      )
                                    }
                                    className="
                                        inline-flex
                                        items-center
                                        gap-1
                                        px-2
                                        py-1
                                        rounded-md
                                        text-[10px]
                                        font-medium
                                        text-[#176B3A]
                                        hover:bg-[#E7F1E3]
                                      "
                                  >
                                    <Edit3 size={11} />
                                    {t("conversation.edit")}
                                  </button>
                                )}

                                {/* Delete (own messages only) */}
                                {isUser && (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(item)}
                                    className="
                                        inline-flex
                                        items-center
                                        gap-1
                                        px-2
                                        py-1
                                        rounded-md
                                        text-[10px]
                                        font-medium
                                        text-red-600
                                        hover:bg-red-50
                                      "
                                  >
                                    <Trash2 size={11} />
                                    {t("conversation.delete")}
                                  </button>
                                )}

                                {/* Save message for potential future advisor sharing */}
                                {!isAudio &&
                                  item.message_id &&
                                  !item.text.startsWith(
                                    "Shared Information from Previous Advisor",
                                  ) && (
                                    <button
                                      type="button"
                                      disabled={
                                        savingMsgId === item.message_id
                                      }
                                      onClick={() =>
                                        void handleSaveMessage(item)
                                      }
                                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium transition ${
                                        savedMessageIds.has(item.message_id)
                                          ? "bg-[#E7F1E3] text-[#176B3A]"
                                          : "text-[#176B3A] hover:bg-[#E7F1E3]"
                                      }`}
                                      title="Save this message to your private Saved Information list"
                                    >
                                      {savedMessageIds.has(item.message_id) ? (
                                        <>
                                          <BookmarkCheck size={11} />
                                          <span>Saved</span>
                                        </>
                                      ) : (
                                        <>
                                          <Bookmark size={11} />
                                          <span>
                                            {savingMsgId === item.message_id
                                              ? "Saving..."
                                              : "Save"}
                                          </span>
                                        </>
                                      )}
                                    </button>
                                  )}

                                {/* Report advisor message */}
                                {!isUser && item.message_id && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReportTargetMessage({
                                        message_id: item.message_id!,
                                        sender: "advisor",
                                        text: item.text,
                                        type: item.type,
                                      });
                                      setReportModalOpen(true);
                                    }}
                                    className="
                                        inline-flex
                                        items-center
                                        gap-1
                                        px-2
                                        py-1
                                        rounded-md
                                        text-[10px]
                                        font-medium
                                        text-red-600
                                        hover:bg-red-50
                                      "
                                  >
                                    <Flag size={11} />
                                    Report
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </main>

            {/* ==================================================
                REPLY COMPOSER PREVIEW
                ================================================== */}

            {replyingTo && (
              <div className="shrink-0 bg-white border-t border-[#DCE8DD] px-3 sm:px-5 py-2.5">
                <div className="w-full max-w-4xl mx-auto flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#E7F1E3] text-[#2F8F4E] flex items-center justify-center shrink-0">
                    <Reply size={15} />
                  </div>

                  <div className="min-w-0 flex-1 border-l-2 border-[#2F8F4E] pl-3">
                    <p className="text-[10px] font-semibold text-[#176B3A]">
                      {t("conversation.replyingTo", {
                        sender:
                          replyingTo.sender === "user"
                            ? t("conversation.yourMessage")
                            : advisorLabels[selectedAdvisor],
                      })}
                    </p>

                    <p className="text-xs text-[#65766A] truncate mt-0.5">
                      {replyingTo.type === "audio"
                        ? t("voice.lastMessageWithDuration", {
                            duration: formatAudioDuration(replyingTo.duration_ms),
                          })
                        : replyingTo.text}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={cancelReply}
                    className="
                      w-8
                      h-8
                      rounded-lg
                      flex
                      items-center
                      justify-center
                      text-[#6B7C70]
                      hover:bg-[#F3F7F1]
                      hover:text-[#173B28]
                    "
                  >
                    <X size={17} />
                  </button>
                </div>
              </div>
            )}

            {/* ==================================================
                MESSAGE COMPOSER
                ================================================== */}

            <footer className="shrink-0 bg-white border-t border-[#DCE8DD] px-2.5 sm:px-4 md:px-6 py-2.5 sm:py-3">
              <div className="w-full max-w-4xl mx-auto">
                {conversation.blocked_by_advisor && (
                  <div
                    role="alert"
                    className="mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700"
                  >
                    This conversation has been restricted by the advisor and is
                    under administrator review.
                  </div>
                )}
                {actionError && (
                  <div
                    role="alert"
                    className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                  >
                    <span>{actionError}</span>
                    <button
                      type="button"
                      onClick={() => setActionError(null)}
                      aria-label={t("voice.dismissError")}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <VoiceStatusBanner
                  errorKey={voice.errorKey}
                  limitReached={voice.isOwner && voice.limitReached}
                  onDismissError={voice.clearError}
                />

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
                    uploading={voice.activeStatus === "uploading"}
                    uploadFailed={voice.errorKey === "voice.errors.uploadFailed"}
                    onSend={() => void voice.handleSend()}
                    onDiscard={voice.discardRecording}
                  />
                ) : (
                  <div
                    className="
                    flex
                    items-end
                    gap-2
                    rounded-2xl
                    border
                    border-[#D5E2D7]
                    bg-[#F3F7F1]
                    p-1.5
                    sm:p-2
                    focus-within:border-[#A9C9AF]
                    focus-within:ring-2
                    focus-within:ring-[#E7F1E3]
                  "
                  >
                    <textarea
                      id="user-chat-composer"
                      ref={composerRef}
                      value={messageText}
                      onChange={(event) => setMessageText(event.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder={t(
                        replyingTo
                          ? "conversation.writeReply"
                          : "conversation.writeMessage",
                      )}
                      rows={1}
                      className="
                        flex-1
                        resize-none
                        bg-transparent
                        outline-none
                        border-none
                        px-2
                        py-2
                        text-sm
                        text-[#173B28]
                        placeholder:text-[#829087]
                        max-h-28
                      "
                    />

                    <VoiceMicButton
                      isSupported={voice.isSupported}
                      permissionDenied={voice.permissionDenied}
                      disabled={sending}
                      onClick={() => void voice.handleMicClick()}
                    />

                    <button
                      type="button"
                      onClick={handleSendMessage}
                      disabled={sending || !messageText.trim()}
                      className="
                        w-10
                        h-10
                        shrink-0
                        rounded-xl
                        flex
                        items-center
                        justify-center
                        bg-[#2F8F4E]
                        text-white
                        hover:bg-[#176B3A]
                        disabled:opacity-40
                        disabled:cursor-not-allowed
                        transition
                      "
                      aria-label={t("conversation.sendMessage")}
                    >
                      <Send size={17} />
                    </button>
                  </div>
                )}

                <p className="text-[9px] sm:text-[10px] text-[#8A978E] mt-1.5 px-1">
                  {t("conversation.sendKeyboardHint")}
                </p>
              </div>
            </footer>
          </>
        )}
      </section>

      <VoiceNoticeModal
        open={voice.noticeOpen}
        onContinue={() => void voice.handleNoticeContinue()}
        onUseText={voice.handleNoticeUseText}
      />

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[300] flex items-end justify-center bg-black/30 backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={() => !deletingAction && setDeleteTarget(null)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full overflow-hidden rounded-t-2xl border border-[#DCE8DD] bg-white shadow-2xl sm:max-w-sm sm:rounded-2xl"
          >
            <div className="border-b border-[#DCE8DD] p-4 sm:p-5">
              <h3 className="text-base font-semibold text-[#173B28]">
                {t("conversation.deleteConfirm")}
              </h3>
            </div>

            <div className="p-3 space-y-1">
              <button
                type="button"
                disabled={deletingAction}
                onClick={() => void confirmDeleteMessage("me")}
                className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-[#F3F7F1] disabled:opacity-50"
              >
                <Trash2 size={17} className="shrink-0 text-[#6B7C70]" />
                <div>
                  <p className="text-sm font-medium text-[#173B28]">
                    {t("voice.deleteForMe")}
                  </p>
                  <p className="text-xs text-[#6B7C70]">
                    {t("voice.deleteForMeHint")}
                  </p>
                </div>
              </button>

              {deleteTarget.sender === "user" && (
                <button
                  type="button"
                  disabled={deletingAction}
                  onClick={() => void confirmDeleteMessage("everyone")}
                  className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 size={17} className="shrink-0 text-red-500" />
                  <div>
                    <p className="text-sm font-medium text-red-600">
                      {t("voice.deleteForEveryone")}
                    </p>
                    <p className="text-xs text-[#6B7C70]">
                      {t("voice.deleteForEveryoneHint")}
                    </p>
                  </div>
                </button>
              )}
            </div>

            <div className="flex justify-end border-t border-[#DCE8DD] p-3">
              <button
                type="button"
                disabled={deletingAction}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-[#173B28] hover:bg-[#F3F7F1]"
              >
                {t("conversation.cancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      {clearModalOpen && (
        <div
          className="fixed inset-0 z-[300] flex items-end justify-center bg-black/30 backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={() => !deletingAction && setClearModalOpen(false)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full overflow-hidden rounded-t-2xl border border-[#DCE8DD] bg-white shadow-2xl sm:max-w-sm sm:rounded-2xl"
          >
            <div className="border-b border-[#DCE8DD] p-4 sm:p-5">
              <h3 className="text-base font-semibold text-[#173B28]">
                {t("voice.clearChatTitle")}
              </h3>
            </div>

            <div className="p-3 space-y-1">
              <button
                type="button"
                disabled={deletingAction}
                onClick={() => void confirmClearChat("me")}
                className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-[#F3F7F1] disabled:opacity-50"
              >
                <Trash2 size={17} className="shrink-0 text-[#6B7C70]" />
                <div>
                  <p className="text-sm font-medium text-[#173B28]">
                    {t("voice.clearForMe")}
                  </p>
                  <p className="text-xs text-[#6B7C70]">
                    {t("voice.clearForMeHint")}
                  </p>
                </div>
              </button>

              <button
                type="button"
                disabled={deletingAction}
                onClick={() => void confirmClearChat("everyone")}
                className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 size={17} className="shrink-0 text-red-500" />
                <div>
                  <p className="text-sm font-medium text-red-600">
                    {t("voice.clearForEveryone")}
                  </p>
                  <p className="text-xs text-[#6B7C70]">
                    {t("voice.clearForEveryoneHint")}
                  </p>
                </div>
              </button>
            </div>

            <div className="flex justify-end border-t border-[#DCE8DD] p-3">
              <button
                type="button"
                disabled={deletingAction}
                onClick={() => setClearModalOpen(false)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-[#173B28] hover:bg-[#F3F7F1]"
              >
                {t("conversation.cancel")}
              </button>
            </div>
          </div>
        </div>
      )}
      {deleteConvoTargetId && (
        <div
          className="fixed inset-0 z-[300] flex items-end justify-center bg-black/30 backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={() => !deletingAction && setDeleteConvoTargetId(null)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="w-full overflow-hidden rounded-t-2xl border border-[#DCE8DD] bg-white shadow-2xl sm:max-w-sm sm:rounded-2xl"
          >
            <div className="border-b border-[#DCE8DD] p-4 sm:p-5">
              <h3 className="text-base font-semibold text-[#173B28]">
                {t("advisorMessages.deleteConversationQuestion", {
                  defaultValue: "Delete this conversation?",
                })}
              </h3>
              <p className="mt-1.5 text-xs leading-5 text-[#6B7C70]">
                {t("advisorMessages.deleteConversationDescription", {
                  defaultValue:
                    "This conversation and all associated messages and voice notes will be permanently deleted. This action cannot be undone.",
                })}
              </p>
            </div>

            <div className="flex justify-end gap-2 p-3">
              <button
                type="button"
                disabled={deletingAction}
                onClick={() => setDeleteConvoTargetId(null)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-[#173B28] hover:bg-[#F3F7F1]"
              >
                {t("conversation.cancel")}
              </button>
              <button
                type="button"
                disabled={deletingAction}
                onClick={() => void confirmDeleteConversation()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {t("conversation.delete")}
              </button>
            </div>
          </div>
        </div>
      )}
      {conversation && (
        <ReportChatModal
          open={reportModalOpen}
          onClose={() => {
            setReportModalOpen(false);
            setReportTargetMessage(null);
          }}
          conversationId={conversation.conversation_id}
          reporterRole="user"
          reportedLabel={`${advisorLabels[selectedAdvisor]} (${conversation.advisor_id})`}
          targetMessage={reportTargetMessage}
        />
      )}
      {conversation && (
        <ShareSavedInfoModal
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          recipientConversation={conversation}
          onShared={(updatedConversation) => {
            setConversation(updatedConversation);
            setConversations((prev) =>
              prev.map((c) =>
                c.conversation_id === updatedConversation.conversation_id
                  ? updatedConversation
                  : c,
              ),
            );
            setSharePromptDismissed((prev) => ({
              ...prev,
              [updatedConversation.conversation_id]: true,
            }));
            setSaveNotice(
              "Selected information shared with your advisor.",
            );
          }}
        />
      )}
    </div>
  );
}

export default UserAdvisorChat;