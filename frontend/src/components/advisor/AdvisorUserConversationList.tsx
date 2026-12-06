import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Clock, MessageCircle, User } from "lucide-react";
import axios from "axios";
import { API_ROOT } from "../../api/apiConfig";
import { getAuthToken } from "../../services/auth";
import AdvisorUserChat from "./AdvisorUserChat";

type AdvisorType = "legal" | "medical" | "psychological";

interface Message {
  message_id: string;
  sender: "user" | "advisor";
  text: string;
  timestamp: string;
  edited?: boolean;
  deleted?: boolean;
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
  advisorId: string;
}

export default function AdvisorUserConversationList({
  advisorId,
}: Props) {
  const { t } = useTranslation();
  const [conversations, setConversations] = useState<Conversation[]>(
    [],
  );

  const [selectedConversationId, setSelectedConversationId] =
    useState<string | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  /*
   * -----------------------------------------------
   * LOAD CONVERSATIONS
   * -----------------------------------------------
   */
  const loadConversations = async () => {
    try {
      setLoading(true);
      setError("");

      const token = getAuthToken();
      const response = await axios.get(
        `${API_ROOT}/advisor/user-conversations`,
        {
          withCredentials: true,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        },
      );

      setConversations(response.data.conversations || []);
    } catch (error: any) {
      console.error(
        "Error loading advisor conversations:",
        error,
      );

      setError(
        error.response?.data?.message ||
          t("conversation.loadError"),
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  /*
   * -----------------------------------------------
   * FORMAT TIME
   * -----------------------------------------------
   */
  const formatTime = (timestamp?: string) => {
    if (!timestamp) {
      return "";
    }

    return new Date(timestamp).toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  /*
   * -----------------------------------------------
   * GET LAST MESSAGE
   * -----------------------------------------------
   */
  const getLastMessage = (conversation: Conversation) => {
    if (
      !conversation.messages ||
      conversation.messages.length === 0
    ) {
      return t("conversation.noMessages");
    }

    const lastMessage =
      conversation.messages[
        conversation.messages.length - 1
      ];

    if (lastMessage.deleted) {
      return t("conversation.messageDeleted");
    }

    return lastMessage.text;
  };

  /*
   * -----------------------------------------------
   * OPEN CHAT
   * -----------------------------------------------
   */
  if (selectedConversationId) {
    return (
      <AdvisorUserChat
        conversationId={selectedConversationId}
        advisorId={advisorId}
        onBack={() => {
          setSelectedConversationId(null);
          loadConversations();
        }}
      />
    );
  }

  /*
   * -----------------------------------------------
   * LOADING
   * -----------------------------------------------
   */
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-transparent">
        <p className="text-sm text-[#495863]">
          {t("conversation.loadingConversations")}
        </p>
      </div>
    );
  }

  /*
   * -----------------------------------------------
   * PAGE
   * -----------------------------------------------
   */
  return (
    <div className="flex h-full flex-col bg-transparent">

      {/* Header */}
      <div className="border-b border-white/35 bg-white/25 px-6 py-4 backdrop-blur-md">
        <div className="flex items-center gap-3">

          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-white/45">
            <MessageCircle className="h-5 w-5 text-[#1E262C]" />
          </div>

          <div>
            <h2 className="text-lg font-semibold text-[#1E262C]">
              {t("conversation.userConversations")}
            </h2>

            <p className="text-sm text-[#495863]">
              {t("conversation.assignedConversations")}
            </p>
          </div>

        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="glass-subcard mx-6 mt-4 p-3 text-sm text-[#1E262C]">
          {error}

          <button
            onClick={loadConversations}
            className="ml-3 font-medium text-[#1E262C] underline transition hover:opacity-75"
          >
            {t("conversation.tryAgain")}
          </button>
        </div>
      )}

      {/* Empty */}
      {!error && conversations.length === 0 && (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">

          <MessageCircle className="mb-3 h-10 w-10 text-[#495863]" />

          <h3 className="font-medium text-[#1E262C]">
            {t("conversation.noConversations")}
          </h3>

          <p className="mt-1 text-sm text-[#495863]">
            {t("conversation.assignedUsersAppear")}
          </p>

        </div>
      )}

      {/* Conversations */}
      {!error && conversations.length > 0 && (
        <div className="flex-1 divide-y divide-white/30 overflow-y-auto">

          {conversations.map((conversation) => (
            <button
              key={conversation.conversation_id}
              onClick={() =>
                setSelectedConversationId(
                  conversation.conversation_id,
                )
              }
              className="
                flex
                w-full
                items-center
                gap-4
                px-6
                py-4
                text-left
                transition
                hover:bg-white/30
              "
            >

              {/* User avatar */}
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/50 bg-white/40">
                <User className="h-6 w-6 text-[#1E262C]" />
              </div>

              {/* Information */}
              <div className="min-w-0 flex-1">

                <div className="flex items-center justify-between gap-3">

                  <span className="font-medium text-[#1E262C]">
                    {t("conversation.userSession", {
                      session: conversation.session_id,
                    })}
                  </span>

                  {conversation.updatedAt && (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-[#495863]">
                      <Clock className="h-3 w-3" />

                      {formatTime(
                        conversation.updatedAt,
                      )}
                    </span>
                  )}

                </div>

                <div className="mt-1 flex items-center gap-2">

                  {/* Advisor type */}
                  <span className="rounded-full border border-white/50 bg-white/40 px-2.5 py-0.5 text-xs font-medium capitalize text-[#1E262C]">
                    {conversation.advisor_type}
                  </span>

                  {/* Status */}
                  <span
                    className={`
                      rounded-full
                      px-2.5
                      py-0.5
                      text-xs
                      ${
                        conversation.status === "active"
                          ? "bg-[#1E262C] text-[#7FFFD4]"
                          : "bg-white/30 text-[#495863]"
                      }
                    `}
                  >
                    {t(`conversation.status.${conversation.status}`)}
                  </span>

                </div>

                <p className="mt-2 truncate text-sm text-[#495863]">
                  {getLastMessage(conversation)}
                </p>

              </div>
            </button>
          ))}

        </div>
      )}
    </div>
  );
}