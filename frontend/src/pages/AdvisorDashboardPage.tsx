import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowRight,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";

import { getMyConversations } from "../api/advisorPortalApi";
import { formatAudioDuration } from "../api/voiceAudioApi";
import type { Conversation } from "../types/advisor";

type MessageSender = "user" | "admin";

type RecentMessageItem = {
  conversation: Conversation;
  message: Conversation["messages"][number];
};

const motivationalMessages = [
  {
    key: "encouragement",
  },
  {
    key: "pause",
  },
  {
    key: "care",
  },
  {
    key: "oneAtATime",
  },
  {
    key: "thankYou",
  },
] as const;

export default function AdvisorDashboardPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [motivationIndex, setMotivationIndex] = useState(0);

  const token = localStorage.getItem("advisor_token") ?? "";

  // Change the hero message every minute.
  useEffect(() => {
    const interval = window.setInterval(() => {
      setMotivationIndex((current) => (current + 1) % motivationalMessages.length);
    }, 60_000);

    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!token) {
      navigate("/advisor/login", { replace: true });
      return;
    }

    let cancelled = false;

    async function loadConversations() {
      try {
        const result = await getMyConversations(token);

        if (cancelled) return;

        setError("");
        setConversations((current) =>
          JSON.stringify(current) === JSON.stringify(result.conversations)
            ? current
            : result.conversations,
        );
      } catch (err) {
        if (cancelled) return;

        setError(
          err instanceof Error
            ? err.message
            : t("advisorPortal.dashboard.loadError"),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadConversations();

    const interval = window.setInterval(() => {
      void loadConversations();
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [token, navigate, t]);

  /*
   * Show the most recent non-deleted message from each requested sender.
   * This uses the messages returned by the existing conversation API.
   */
  const getRecentMessages = (sender: MessageSender): RecentMessageItem[] =>
    conversations
      .flatMap((conversation) => {
        const message = [...conversation.messages]
          .reverse()
          .find(
            (item) =>
              !item.deleted && String(item.sender).toLowerCase() === sender,
          );

        return message ? [{ conversation, message }] : [];
      })
      // The API already supplies the advisor's conversations; keep its order
      // rather than depending on timestamp fields that may not exist on messages.
      .slice(0, 5);

  const recentUserMessages = getRecentMessages("user");
  const recentAdminMessages = getRecentMessages("admin");
  const currentMotivation = motivationalMessages[motivationIndex];

  const openUserConversations = () => {
    // Matches the existing "User Conversations" item in AdvisorSidebar.
    navigate("/advisor");
  };

  const openAdminChat = () => {
    // Matches the existing "Admin Chat" item in AdvisorSidebar.
    navigate("/advisor/messages");
  };

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-9">
        {/* Main page heading */}
        <header className="mb-6 sm:mb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#455A64]">
            {t("advisorPortal.dashboard.workspace")}
          </p>
          <h1 className="mt-2 max-w-4xl text-2xl font-bold leading-tight tracking-tight text-[#1E262C] sm:text-3xl lg:text-[2.15rem]">
            {t("advisorPortal.dashboard.welcome")}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#455A64] sm:text-base sm:leading-7">
            {t("advisorPortal.dashboard.intro")}
          </p>
        </header>

        {/* Rotating motivational hero — no illustration on the right */}
        <section className="glass-card-elevated relative mb-7 overflow-hidden px-5 py-7 sm:px-8 sm:py-9 lg:px-10 lg:py-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-16 h-40 w-40 rounded-full border border-[#5CE1E6]/25 sm:-right-4 sm:-top-16 sm:h-56 sm:w-56"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 right-20 h-32 w-32 rounded-full bg-white/30 sm:right-32 sm:h-36 sm:w-36"
          />

          <div
            key={currentMotivation.key}
            aria-live="polite"
            className="relative max-w-3xl"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#455A64]">
              {t(`advisorPortal.dashboard.motivation.${currentMotivation.key}.label`)}
            </p>
            <h2 className="mt-4 max-w-3xl font-serif text-2xl italic leading-snug tracking-tight text-[#1E262C] sm:text-3xl sm:leading-snug lg:text-[2.2rem]">
              {t(`advisorPortal.dashboard.motivation.${currentMotivation.key}.headline`)}
            </h2>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-[#455A64] sm:text-base sm:leading-7">
              {t(`advisorPortal.dashboard.motivation.${currentMotivation.key}.body`)}
            </p>
            <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={openUserConversations}
                className="glass-pill-glow inline-flex w-full items-center justify-center gap-2 px-6 py-3 text-sm font-semibold sm:w-auto"
              >
                {t("advisorPortal.dashboard.goToConversations")}
                <ArrowRight size={16} />
              </button>

              <div className="flex items-center gap-2" aria-label={t("advisorPortal.dashboard.messagePosition", { current: motivationIndex + 1, total: motivationalMessages.length })}>
                {motivationalMessages.map((message, index) => (
                  <span
                    key={message.key}
                    aria-hidden="true"
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      index === motivationIndex
                        ? "w-6 bg-[#1E262C]"
                        : "w-1.5 bg-[#1E262C]/25"
                    }`}
                  />
                ))}
                <span className="ml-1 text-[11px] text-[#455A64]">
                  {t("advisorPortal.dashboard.newThought")}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Privacy reminder: plain text, not a card */}
        <aside className="mb-8 flex max-w-5xl items-start gap-3 border-l-2 border-[#5CE1E6] py-1 pl-4 sm:mb-10 sm:gap-4 sm:pl-5">
          <ShieldCheck
            size={21}
            strokeWidth={1.8}
            className="mt-0.5 shrink-0 text-[#1E262C]"
          />
          <div>
            <h2 className="font-semibold text-[#1E262C]">
              {t("advisorPortal.dashboard.privacyTitle")}
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-[#455A64]">
              {t("advisorPortal.dashboard.privacyDescription")}
            </p>
          </div>
        </aside>

        {/* Error message */}
        {error && (
          <div
            role="alert"
            className="glass-subcard mb-6 border-red-300/60 bg-red-50/75 px-4 py-3 text-sm text-red-700 sm:px-5"
          >
            {error}
          </div>
        )}

        {/* Separate recent message lists */}
        <section>
          <div className="mb-5">
            <h2 className="text-xl font-bold tracking-tight text-[#1E262C] sm:text-2xl">
              {t("advisorPortal.dashboard.recentMessages")}
            </h2>
            <p className="mt-1 text-sm leading-6 text-[#455A64]">
              {t("advisorPortal.dashboard.recentMessagesDescription")}
            </p>
          </div>

          {loading ? (
            <div className="glass-card px-5 py-8">
              <div className="flex items-center justify-center gap-3 text-sm text-[#455A64]">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-[#5CE1E6]" />
                {t("advisorPortal.dashboard.loading")}
              </div>
            </div>
          ) : (
            <div className="grid min-w-0 gap-6 lg:grid-cols-2">
              <RecentMessageSection
                title={t("advisorPortal.dashboard.recentUserMessages")}
                description={t("advisorPortal.dashboard.userMessagesDescription")}
                items={recentUserMessages}
                emptyMessage={t("advisorPortal.dashboard.noUserMessages")}
                onOpenMessages={openUserConversations}
              />

              <RecentMessageSection
                title={t("advisorPortal.dashboard.recentAdminMessages")}
                description={t("advisorPortal.dashboard.adminMessagesDescription")}
                items={recentAdminMessages}
                emptyMessage={t("advisorPortal.dashboard.noAdminMessages")}
                onOpenMessages={openAdminChat}
              />
            </div>
          )}
        </section>

        <footer className="mt-8 border-t border-white/35 pt-4 text-xs leading-5 text-[#455A64]">
          {t("advisorPortal.dashboard.footer")}
        </footer>
      </div>
    </main>
  );
}

type RecentMessageSectionProps = {
  title: string;
  description: string;
  items: RecentMessageItem[];
  emptyMessage: string;
  onOpenMessages: () => void;
};

function RecentMessageSection({
  title,
  description,
  items,
  emptyMessage,
  onOpenMessages,
}: RecentMessageSectionProps) {
  const { t } = useTranslation();

  return (
    <section className="min-w-0">
      <div className="mb-3">
        <h3 className="font-semibold text-[#1E262C]">{title}</h3>
        <p className="mt-1 text-xs leading-5 text-[#455A64]">{description}</p>
      </div>

      {items.length === 0 ? (
        <div className="glass-subcard border-dashed px-4 py-6">
          <MessageCircle size={19} className="mb-2 text-[#5CE1E6]" />
          <p className="text-sm text-[#455A64]">{emptyMessage}</p>
        </div>
      ) : (
        <div className="glass-card overflow-hidden">
          {items.map(({ conversation, message }, index) => (
            <button
              key={`${conversation.conversation_id}-${String(message.sender)}-${index}`}
              type="button"
              onClick={onOpenMessages}
              aria-label={t("advisorPortal.dashboard.openMessages", { session: conversation.session_id })}
              className={`group flex w-full min-w-0 items-start gap-3 px-4 py-4 text-left transition hover:bg-white/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#5CE1E6] sm:px-5 ${
                index < items.length - 1 ? "border-b border-white/35" : ""
              }`}
            >
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-[#1E262C] text-[#7FFFD4]">
                <MessageCircle size={17} />
              </span>

              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#1E262C]">
                  {t("advisorPortal.dashboard.session", { session: conversation.session_id.slice(0, 8) })}
                </span>
                <span className="mt-1 block break-words text-sm leading-5 text-[#455A64]">
                  {message.type === "audio"
                    ? t("voice.lastMessageWithDuration", {
                        duration: formatAudioDuration(message.audio?.duration_ms),
                      })
                    : message.text || t("advisorPortal.dashboard.messageNoText")}
                </span>
              </span>

              <ArrowRight
                size={16}
                className="mt-1 shrink-0 text-[#1E262C] transition-transform group-hover:translate-x-0.5"
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
