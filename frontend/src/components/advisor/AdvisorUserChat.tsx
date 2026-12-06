import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Ban, Flag, MessageCircle, Send, User } from "lucide-react";
import axios from "axios";
import { API_ROOT } from "../../api/apiConfig";
import { getAuthToken } from "../../services/auth";
import socket, { connectSocket } from "../../services/socket";
import ReportChatModal from "../chat/ReportChatModal";

type AdvisorType = "legal" | "medical" | "psychological";

interface Message {
  message_id: string;
  sender: "user" | "advisor";
  text: string;
  timestamp: string;
  edited?: boolean;
  deleted?: boolean;
  deletedForEveryone?: boolean;
}

interface Conversation {
  conversation_id: string;
  session_id: string;
  advisor_id: string;
  advisor_type: AdvisorType;
  status: "active" | "closed";
  messages: Message[];
  createdAt?: string;
  updatedAt?: string;
}

interface Props {
  conversationId: string;
  advisorId: string;
  onBack?: () => void;
}

export default function AdvisorUserChat({
  conversationId,
  advisorId,
  onBack,
}: Props) {
  const { t } = useTranslation();
  const [conversation, setConversation] =
    useState<Conversation | null>(null);

  const [messages, setMessages] = useState<Message[]>([]);

  const [messageText, setMessageText] = useState("");

  const [loading, setLoading] = useState(true);

  const [sending, setSending] = useState(false);

  const [error, setError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [defaultBlock, setDefaultBlock] = useState(false);

  const conversationIdRef = useRef(conversationId);

  useEffect(() => {
    connectSocket();
  }, []);

  /*
   * -----------------------------------------------
   * LOAD CONVERSATION
   * -----------------------------------------------
   */
  const loadConversation = async () => {
    try {
      setLoading(true);
      setError("");

      const token = getAuthToken();
      const response = await axios.get(
        `${API_ROOT}/advisor/user-conversations/${conversationId}`,
        {
          withCredentials: true,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );

      const loadedConversation: Conversation =
        response.data.conversation;

      setConversation(loadedConversation);

      setMessages(loadedConversation.messages || []);
    } catch (error: any) {
      console.error("Error loading conversation:", error);

      setError(
        error.response?.data?.message ||
          t("conversation.loadError"),
      );
    } finally {
      setLoading(false);
    }
  };

  /*
   * -----------------------------------------------
   * SEND MESSAGE
   * -----------------------------------------------
   */
  const sendMessage = () => {
    const text = messageText.trim();

    if (
      !text ||
      !conversation ||
      conversation.status !== "active" ||
      sending
    ) {
      return;
    }

    setSending(true);

    socket.emit("advisor_user_send_message", {
      conversation_id: conversation.conversation_id,
      advisor_id: advisorId,
      text,
    });

    setMessageText("");

    setTimeout(() => {
      setSending(false);
    }, 300);
  };

  /*
   * -----------------------------------------------
   * RECEIVE MESSAGE
   * -----------------------------------------------
   */
  useEffect(() => {
    const handleMessage = (data: {
      conversation_id: string;
      message: Message;
    }) => {
      if (
        data.conversation_id !== conversationIdRef.current
      ) {
        return;
      }

      setMessages((previous) => {
        if (
          previous.some(
            (message) =>
              message.message_id ===
              data.message.message_id,
          )
        ) {
          return previous;
        }

        return [...previous, data.message];
      });
    };

    socket.on("user_advisor_message", handleMessage);

    return () => {
      socket.off("user_advisor_message", handleMessage);
    };
  }, []);

  /*
   * -----------------------------------------------
   * LOAD + JOIN SOCKET ROOM
   * -----------------------------------------------
   */
  useEffect(() => {
    conversationIdRef.current = conversationId;

    loadConversation();

    socket.emit("advisor_user_join", {
      conversation_id: conversationId,
      advisor_id: advisorId,
    });

    return () => {
      socket.emit(
        "advisor_user_leave",
        conversationId,
      );
    };
  }, [conversationId, advisorId]);

  /*
   * -----------------------------------------------
   * FORMAT TIME
   * -----------------------------------------------
   */
  const formatTime = (timestamp: string) => {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  /*
   * -----------------------------------------------
   * LOADING
   * -----------------------------------------------
   */
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-transparent">
        <p className="text-sm text-[#455A64]">
          {t("conversation.loading")}
        </p>
      </div>
    );
  }

  /*
   * -----------------------------------------------
   * ERROR
   * -----------------------------------------------
   */
  if (error && !conversation) {
    return (
      <div className="flex h-full flex-col bg-transparent">
        <div className="border-b border-white/40 p-4">
          {onBack && (
            <button
              onClick={onBack}
              className="
                rounded-xl
                p-2
                text-[#1E262C]
                transition
                hover:bg-white/45
              "
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex flex-1 items-center justify-center p-6">
          <div className="glass-subcard rounded-2xl border-red-200/70 bg-red-50/75 p-4 text-sm text-red-700">
            {error}
          </div>
        </div>
      </div>
    );
  }

  if (!conversation) {
    return null;
  }

  /*
   * -----------------------------------------------
   * CHAT
   * -----------------------------------------------
   */
  return (
    <div className="flex h-full flex-col bg-transparent">

      {/* Header */}
      <div className="flex items-center gap-3 border-b border-white/40 bg-white/30 px-4 py-3 backdrop-blur-xl">

        {onBack && (
          <button
            onClick={onBack}
            className="
              rounded-xl
              p-2
              text-[#1E262C]
              transition
              hover:bg-white/45
            "
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}

        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/60 bg-white/50">
          <User className="h-5 w-5 text-[#1E262C]" />
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-[#1E262C]">
            {t("conversation.user")}
          </h2>

          <p className="text-xs text-[#455A64]">
            {t("conversation.sessionLabel", {
              session: conversation.session_id,
            })}
          </p>

          <p className="text-xs capitalize text-[#455A64]">
            {t(`conversation.advisor.${conversation.advisor_type}`, {
              defaultValue: conversation.advisor_type,
            })}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setDefaultBlock(false);
              setReportOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-amber-200/80 bg-amber-50/80 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100/90"
            aria-label="Report user"
          >
            <Flag className="h-3.5 w-3.5" />
            <span>Report</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setDefaultBlock(true);
              setReportOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-red-200/80 bg-red-50/80 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100/90"
            aria-label="Block and report user"
          >
            <Ban className="h-3.5 w-3.5" />
            <span>Block</span>
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mt-3 rounded-xl border border-red-200/80 bg-red-50/80 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">

        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center text-center">
            <div>
              <MessageCircle className="mx-auto mb-2 h-8 w-8 text-[#455A64]" />

              <p className="text-sm text-[#455A64]">
                {t("conversation.noMessages")}
              </p>
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isAdvisor =
            message.sender === "advisor";

          const isDeleted =
            message.deleted ||
            message.deletedForEveryone;

          return (
            <div
              key={message.message_id}
              className={`flex ${
                isAdvisor
                  ? "justify-end"
                  : "justify-start"
              }`}
            >
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-2 ${
                  !isDeleted &&
                  message.text.startsWith(
                    "Shared Information from Previous Advisor",
                  )
                    ? "border border-[#7FFFD4]/60 bg-white/55 text-[#1E262C]"
                    : isAdvisor
                      ? "rounded-br-md border border-[#7FFFD4]/45 bg-[#1E262C] text-white"
                      : "rounded-bl-md border border-white/50 bg-white/50 text-[#1E262C]"
                }`}
              >
                {!isDeleted &&
                  message.text.startsWith(
                    "Shared Information from Previous Advisor",
                  ) && (
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#1E262C]">
                      Shared Information from Previous Advisor
                    </p>
                  )}
                <p
                  className={`whitespace-pre-wrap break-words text-sm ${
                    isDeleted
                      ? "italic opacity-70"
                      : ""
                  }`}
                >
                  {isDeleted
                    ? t("conversation.messageDeleted")
                    : message.text.startsWith(
                          "Shared Information from Previous Advisor\n",
                        )
                      ? message.text.replace(
                          "Shared Information from Previous Advisor\n",
                          "",
                        )
                      : message.text}
                </p>

                <div
                  className={`mt-1 text-[10px] ${
                    isAdvisor
                      ? "text-white/75"
                      : "text-[#495863]"
                  }`}
                >
                  {formatTime(message.timestamp)}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Input */}
      {conversation.status === "active" ? (
        <div className="border-t border-white/35 bg-white/30 p-3 backdrop-blur-md">

          <div className="flex items-end gap-2">

            <textarea
              value={messageText}
              onChange={(event) =>
                setMessageText(event.target.value)
              }
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={t("conversation.writeMessage")}
              rows={1}
              className="glass-input max-h-32 min-h-[44px] flex-1 resize-none px-4 py-2 text-sm"
            />

            <button
              onClick={sendMessage}
              disabled={
                !messageText.trim() || sending
              }
              className="glass-pill-glow h-[44px] w-[44px] p-0 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-5 w-5" />
            </button>

          </div>

          <p className="mt-1 text-[11px] text-[#495863]">
            {t("conversation.sendKeyboardHint")}
          </p>
        </div>
      ) : (
        <div className="border-t border-white/35 bg-white/25 p-4 text-center text-sm text-[#495863]">
          {t("conversation.status.closed")}
        </div>
      )}

      <ReportChatModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        conversationId={conversation.conversation_id}
        reporterRole="advisor"
        reportedLabel={conversation.session_id}
        defaultBlockUser={defaultBlock}
      />
    </div>
  );
}