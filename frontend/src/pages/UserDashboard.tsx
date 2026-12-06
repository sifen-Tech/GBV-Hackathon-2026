import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";

import {
  ArrowRight,
  BookOpen,
  Bot,
  FileCheck2,
  Heart,
  Info,
  Lock,
  MessageCircle,
  Scale,
  ShieldAlert,
} from "lucide-react";

import {
  getUserConversations,
  type AdvisorType,
  type Conversation,
} from "../api/conversationApi";
import {
  getAvailableAdvisors,
  type AdvisorTypeSummary,
} from "../api/advisorApi";
import { formatAudioDuration } from "../api/voiceAudioApi";
import { openRagAdvisorWidget } from "../utils/ragWidgetEvent";

/*
  SafeLink Dashboard
  ------------------------------------------------------------
  #FAFBF7  mist      - page background
  #E7F1E3  mint      - soft surfaces
  #2F8F4E  green     - actions / accents
  #176B3A  forest    - dark green surfaces
  #173B28  ink       - main text
*/

const advisorTypes: {
  type: AdvisorType;
  title: string;
  description: string;
  icon: typeof Heart;
}[] = [
  {
    type: "medical",
    title: "dashboard.medical",
    description: "dashboard.medicalDescription",
    icon: Heart,
  },
  {
    type: "legal",
    title: "dashboard.legal",
    description: "dashboard.legalDescription",
    icon: Scale,
  },
  {
    type: "psychological",
    title: "dashboard.emotional",
    description: "dashboard.emotionalDescription",
    icon: MessageCircle,
  },
];

export default function UserDashboard() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [conversations, setConversations] = useState<Conversation[]>([]);

  const [loadingConversation, setLoadingConversation] = useState(true);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [availabilitySummary, setAvailabilitySummary] = useState<
    Record<AdvisorType, AdvisorTypeSummary> | null
  >(null);

  /* ======================================================================== */
  /* LOAD SAVED SESSION                                                       */
  /* ======================================================================== */

  useEffect(() => {
    const savedSession = localStorage.getItem("safelink_session");

    if (!savedSession) {
      setLoadingConversation(false);
      return;
    }

    try {
      const parsedSession = JSON.parse(savedSession);

      if (parsedSession?.safelink_id) {
        setSessionId(parsedSession.safelink_id);
      }
    } catch (error) {
      console.error("Unable to read saved session:", error);
    }

    setLoadingConversation(false);
  }, []);

  /* ======================================================================== */
  /* LOAD CONVERSATIONS                                                       */
  /* ======================================================================== */

  useEffect(() => {
    if (!sessionId) {
      return;
    }

    const loadConversations = async () => {
      setLoadingConversation(true);

      try {
        const result = await getUserConversations(sessionId);

        setConversations(result);
      } catch (error) {
        console.error("Unable to load conversations:", error);

        setConversations([]);
      } finally {
        setLoadingConversation(false);
      }
    };

    loadConversations();

    getAvailableAdvisors()
      .then((res) => setAvailabilitySummary(res.summary))
      .catch(() => {});
  }, [sessionId]);

  /* ======================================================================== */
  /* OPEN CHAT                                                                 */
  /* ======================================================================== */

  const openChat = (advisorType: AdvisorType = "medical") => {
    localStorage.setItem("safelink_selected_advisor", advisorType);
    if (sessionId) {
      localStorage.setItem(
        `safelink_selected_advisor_${sessionId}`,
        advisorType,
      );
    }

    navigate("/user/dashboard/chat");
  };

  const openRagSupport = () => {
    openRagAdvisorWidget();
  };

  /* ======================================================================== */
  /* RESOURCES                                                                 */
  /* ======================================================================== */

  const openAwareness = () => {
    navigate("/awareness");
  };

  const openInformation = () => {
    navigate("/information");
  };

  /* ======================================================================== */
  /* FIND CONVERSATION                                                        */
  /* ======================================================================== */

  const getConversationForAdvisor = (
    advisorType: AdvisorType,
  ): Conversation | null => {
    return (
      conversations.find(
        (conversation) => conversation.advisor_type === advisorType,
      ) ?? null
    );
  };

  /* ======================================================================== */
  /* UNREAD                                                                    */
  /* ======================================================================== */

  const hasUnreadAdvisorMessage = (
    conversation: Conversation | null,
  ): boolean => {
    if (!conversation) {
      return false;
    }

    return conversation.messages.some(
      (message) =>
        message.sender === "advisor" && !message.deleted && !message.seen_at,
    );
  };

  const totalUnreadMessages = conversations.reduce((total, conversation) => {
    return (
      total +
      conversation.messages.filter(
        (message) =>
          message.sender === "advisor" && !message.deleted && !message.seen_at,
      ).length
    );
  }, 0);

  /* ======================================================================== */
  /* RECENT CONVERSATIONS                                                      */
  /* ======================================================================== */

  const recentConversations = [...conversations]
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )
    .slice(0, 3);

  /* ======================================================================== */
  /* NO SESSION                                                                */
  /* ======================================================================== */

  if (!sessionId) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-transparent px-6 text-[#1E262C]">
        <div className="glass-card-elevated w-full max-w-md p-8 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-white/45">
            <Lock size={28} strokeWidth={1.8} className="text-[#1E262C]" />
          </div>

          <h1 className="mt-6 text-3xl font-bold tracking-tight text-[#1E262C]">
            {t("dashboard.privateSpace")}
          </h1>

          <p className="mt-3 leading-7 text-[#3D4B56]">
            {t("dashboard.sessionMissing")}
          </p>

          <button
            type="button"
            onClick={() => navigate("/create")}
            className="glass-pill-glow mt-7 w-full px-6 py-3.5 text-sm"
          >
            {t("dashboard.startSession")}
          </button>

          <button
            type="button"
            onClick={() => navigate("/")}
            className="glass-pill-secondary mt-3 w-full px-6 py-3.5 text-sm"
          >
            {t("dashboard.backHome")}
          </button>
        </div>
      </main>
    );
  }

  /* ======================================================================== */
  /* DASHBOARD                                                                */
  /* ======================================================================== */

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="min-w-0">
          <div className="mx-auto max-w-[1180px] px-4 py-7 sm:px-7 sm:py-8 lg:px-9 lg:py-10">
            {/* ============================================================= */}
            {/* DASHBOARD HEADER                                                */}
            {/* ============================================================= */}

            <header className="mb-9">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex items-start gap-4">
                  <div>
                    <h1 className="mt-1 text-[28px] font-bold tracking-tight text-[#1E262C] sm:text-[36px]">
                      {t("dashboard.welcome")}
                    </h1>

                    <p className="mt-2 text-[#3D4B56]">
                      {t("dashboard.prompt")}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {totalUnreadMessages > 0 && (
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#7FFFD4]/70 bg-white/40 px-3.5 py-1.5 text-xs font-semibold text-[#1E262C] backdrop-blur-md">
                      <span className="h-2 w-2 rounded-full bg-[#5CE1E6] shadow-[0_0_8px_#5CE1E6]" />
                      {t("dashboard.newMessage", { count: totalUnreadMessages })}
                    </span>
                  )}

                  <div className="inline-flex items-center gap-2 rounded-full border border-white/45 bg-white/30 px-3.5 py-1.5 text-xs font-medium text-[#3D4B56] backdrop-blur-md">
                    <Lock size={14} />
                    <span>{t("dashboard.privateSession")}</span>
                  </div>
                </div>
              </div>
            </header>

            {/* ============================================================= */}
            {/* PRIMARY SUPPORT AREA                                            */}
            {/* ============================================================= */}

            <section className="glass-card mb-9 overflow-hidden">
              <div className="flex flex-col gap-7 px-6 py-7 sm:px-9 sm:py-9 md:flex-row md:items-center md:justify-between">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2.5 text-[#1E262C]">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-white/45 shadow-sm">
                      <MessageCircle size={18} strokeWidth={1.8} />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#3D4B56]">
                      {t("dashboard.safeStart")}
                    </span>
                  </div>

                  <h2 className="mt-4 text-[26px] font-bold leading-tight tracking-tight text-[#1E262C] sm:text-[34px]">
                    {t("dashboard.reassurance")}
                  </h2>

                  <p className="mt-3 max-w-xl text-sm leading-7 text-[#3D4B56] sm:text-base">
                    {t("dashboard.conversationIntro")}
                  </p>

                  <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={openRagSupport}
                      className="glass-pill-glow group gap-3 px-6 py-3.5 text-sm"
                    >
                      <Bot size={17} className="text-[#7FFFD4]" />
                      <span>{t("rag.title")}</span>
                      <ArrowRight
                        size={17}
                        className="text-[#7FFFD4] transition-transform duration-200 group-hover:translate-x-1"
                      />
                    </button>

                    <div className="flex items-center gap-2 text-xs text-[#3D4B56]">
                      <Lock size={14} className="text-[#1E262C]" />
                      <span>{t("dashboard.privateAtPace")}</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* ============================================================= */}
            {/* GBV REPORTING                                                   */}
            {/* ============================================================= */}

            <section className="glass-card mb-9 p-6 sm:p-8">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2 text-[#1E262C]">
                    <ShieldAlert size={18} aria-hidden="true" />
                    <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#3D4B56]">
                      {t("report.dashboard.eyebrow")}
                    </span>
                  </div>
                  <h2 className="mt-2 text-[22px] font-bold tracking-tight text-[#1E262C]">
                    {t("report.dashboard.title")}
                  </h2>
                  <p className="mt-1.5 text-sm leading-6 text-[#3D4B56]">
                    {t("report.dashboard.description")}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      navigate("/user/report/urgent", {
                        state: { from: "/user/dashboard" },
                      })
                    }
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-red-300/70 bg-red-50/75 px-5 py-2.5 text-sm font-semibold text-red-900 backdrop-blur-sm transition hover:bg-red-100/90"
                  >
                    <ShieldAlert size={16} />
                    <span>{t("report.dashboard.urgentButton")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate("/user/report")}
                    className="glass-pill-glow gap-2 px-6 py-2.5 text-sm"
                  >
                    <span>{t("report.dashboard.reportButton")}</span>
                    <ArrowRight size={16} className="text-[#7FFFD4]" />
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate("/user/reports")}
                    className="glass-pill-secondary gap-2 px-5 py-2.5 text-sm"
                  >
                    <FileCheck2 size={16} className="text-[#1E262C]" />
                    <span>{t("report.myReports.title")}</span>
                  </button>
                </div>
              </div>
            </section>

            {/* ============================================================= */}
            {/* SUPPORT OPTIONS                                                 */}
            {/* ============================================================= */}

            <section className="mb-9">
              <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-[23px] font-bold tracking-tight text-[#1E262C]">
                    {t("dashboard.chooseSupport")}
                  </h2>
                  <p className="mt-1 text-sm text-[#495863]">
                    {t("dashboard.switchAdvisors")}
                  </p>
                </div>
              </div>

              <div className="glass-card overflow-hidden">
                <button
                  type="button"
                  onClick={openRagSupport}
                  className="group flex w-full items-center gap-4 border-b border-white/35 bg-white/25 px-6 py-5 text-left transition hover:bg-white/40"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#7FFFD4]/70 bg-[#1E262C] text-[#7FFFD4] transition group-hover:shadow-[0_0_16px_rgba(92,225,230,0.4)]">
                    <Bot size={20} strokeWidth={1.8} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-[#1E262C]">
                        {t("rag.title")}
                      </h3>
                      <span className="rounded-full border border-[#5CE1E6]/60 bg-white/45 px-2.5 py-0.5 text-[10px] font-bold text-[#1E262C]">
                        AI
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-[#3D4B56]">
                      {t("rag.subtitle")}
                    </p>
                  </div>
                  <ArrowRight
                    size={17}
                    className="shrink-0 text-[#1E262C] transition-transform group-hover:translate-x-1"
                  />
                </button>
                {advisorTypes.map((advisor, index) => {
                  const conversation = getConversationForAdvisor(advisor.type);
                  const unread = hasUnreadAdvisorMessage(conversation);
                  const AdvisorIcon = advisor.icon;
                  const typeSummary = availabilitySummary?.[advisor.type];

                  return (
                    <button
                      key={advisor.type}
                      type="button"
                      onClick={() => openChat(advisor.type)}
                      className={`group flex w-full items-center gap-4 px-6 py-5 text-left transition hover:bg-white/35 ${
                        index < advisorTypes.length - 1
                          ? "border-b border-white/30"
                          : ""
                      }`}
                    >
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/50 bg-white/40 text-[#1E262C] transition group-hover:border-[#7FFFD4] group-hover:bg-[#1E262C] group-hover:text-[#7FFFD4]">
                        <AdvisorIcon size={20} strokeWidth={1.8} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-[#1E262C]">
                            {t(advisor.title)}
                          </h3>

                          {typeSummary && (
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                                typeSummary.status === "available"
                                  ? "border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]"
                                  : typeSummary.status === "active_outside_hours"
                                    ? "bg-amber-50/80 text-amber-900"
                                    : "bg-white/30 text-[#495863]"
                              }`}
                            >
                              {typeSummary.active_count > 0
                                ? typeSummary.status === "available"
                                  ? t("dashboard.advisorAvailableNow", {
                                      count: typeSummary.in_hours_count,
                                      defaultValue: "{{count}} available now",
                                    })
                                  : t("dashboard.advisorActiveCount", {
                                      count: typeSummary.active_count,
                                      defaultValue: "{{count}} active (off-hours)",
                                    })
                                : t("dashboard.advisorUnavailable", {
                                    defaultValue: "No active advisor",
                                  })}
                            </span>
                          )}

                          {unread && (
                            <span className="rounded-full bg-[#1E262C] px-2.5 py-0.5 text-[10px] font-bold text-[#7FFFD4]">
                              {t("dashboard.newMessageLabel")}
                            </span>
                          )}
                        </div>

                        <p className="mt-1 text-sm text-[#3D4B56]">
                          {t(advisor.description)}
                          {typeSummary?.sample_advisor_name
                            ? ` • ${typeSummary.sample_advisor_name}${
                                typeSummary.working_hours
                                  ? ` (${typeSummary.working_hours.start}–${typeSummary.working_hours.end})`
                                  : ""
                              }`
                            : ""}
                        </p>
                      </div>

                      <ArrowRight
                        size={17}
                        className="shrink-0 text-[#1E262C] transition-transform group-hover:translate-x-1"
                      />
                    </button>
                  );
                })}
              </div>
            </section>

            {/* ============================================================= */}
            {/* RECENT CONVERSATIONS                                            */}
            {/* ============================================================= */}

            <section>
              <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-[23px] font-bold tracking-tight text-[#1E262C]">
                    {t("dashboard.recent")}
                  </h2>
                  <p className="mt-1 text-sm text-[#495863]">
                    {t("dashboard.continue")}
                  </p>
                </div>
              </div>

              {loadingConversation ? (
                <div className="glass-card p-6">
                  <div className="flex items-center gap-3 text-sm text-[#3D4B56]">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/50 border-t-[#1E262C]" />
                    {t("dashboard.loadingConversations")}
                  </div>
                </div>
              ) : recentConversations.length > 0 ? (
                <div className="glass-card overflow-hidden">
                  {recentConversations.map((conversation, index) => {
                    const advisor = advisorTypes.find(
                      (item) => item.type === conversation.advisor_type,
                    );

                    const lastMessage =
                      conversation.messages
                        ?.filter((message) => !message.deleted)
                        .slice(-1)[0] ?? null;

                    const unread = hasUnreadAdvisorMessage(conversation);
                    const AdvisorIcon = advisor?.icon ?? MessageCircle;

                    const advisorName =
                      conversation.advisor_type === "psychological"
                        ? t("dashboard.emotional")
                        : t(`dashboard.${conversation.advisor_type}`);

                    return (
                      <button
                        key={conversation.conversation_id}
                        type="button"
                        onClick={() => openChat(conversation.advisor_type)}
                        className={`group flex w-full items-center gap-4 px-6 py-5 text-left transition hover:bg-white/35 ${
                          index < recentConversations.length - 1
                            ? "border-b border-white/30"
                            : ""
                        }`}
                      >
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/50 bg-white/40 text-[#1E262C]">
                          <AdvisorIcon size={20} strokeWidth={1.8} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-3">
                            <h3 className="font-semibold text-[#1E262C]">
                              {t("dashboard.advisorTitle", { advisorType: advisorName })}
                            </h3>

                            {unread && (
                              <span className="rounded-full bg-[#1E262C] px-2.5 py-0.5 text-[10px] font-bold text-[#7FFFD4]">
                                {t("dashboard.new")}
                              </span>
                            )}

                            <span className="ml-auto shrink-0 text-[10px] text-[#495863]">
                              {new Date(
                                conversation.created_at,
                              ).toLocaleDateString()}
                            </span>
                          </div>

                          <p
                            className={`mt-1 truncate text-sm ${
                              unread
                                ? "font-semibold text-[#1E262C]"
                                : "text-[#3D4B56]"
                            }`}
                          >
                            {unread
                              ? t("dashboard.advisorNewMessage")
                              : lastMessage
                                ? lastMessage.type === "audio"
                                  ? t("voice.lastMessageWithDuration", {
                                      duration: formatAudioDuration(
                                        lastMessage.audio?.duration_ms,
                                      ),
                                    })
                                  : lastMessage.text
                                : t("dashboard.startChatting")}
                          </p>
                        </div>

                        <ArrowRight
                          size={17}
                          className="shrink-0 text-[#1E262C] transition-transform group-hover:translate-x-1"
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="glass-card p-6">
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/50 bg-white/40 text-[#1E262C]">
                      <MessageCircle size={20} />
                    </div>

                    <div>
                      <h3 className="font-semibold text-[#1E262C]">
                        {t("dashboard.noneYet")}
                      </h3>
                      <p className="mt-1 text-sm text-[#3D4B56]">
                        {t("dashboard.chooseAdvisor")}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* ============================================================= */}
            {/* SIMPLE RESOURCES                                                */}
            {/* ============================================================= */}

            <section className="mt-10 border-t border-white/35 pt-7">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#1E262C]">
                    {t("dashboard.moreInfo")}
                  </p>
                  <p className="mt-1 text-xs text-[#495863]">
                    {t("dashboard.exploreResources")}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={openAwareness}
                    className="glass-pill-secondary min-h-[40px] gap-2 px-4 py-2 text-xs"
                  >
                    <BookOpen size={15} className="text-[#1E262C]" />
                    {t("common.awareness")}
                  </button>

                  <button
                    type="button"
                    onClick={openInformation}
                    className="glass-pill-secondary min-h-[40px] gap-2 px-4 py-2 text-xs"
                  >
                    <Info size={15} className="text-[#1E262C]" />
                    {t("dashboard.about")}
                  </button>
                </div>
              </div>
            </section>

            {/* ============================================================= */}
            {/* FOOTER                                                         */}
            {/* ============================================================= */}

            <footer className="mt-8 flex flex-col gap-2 border-t border-white/35 pt-5 text-xs text-[#495863] sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-2 font-medium text-[#1E262C]">
                <span>SafeLink</span>
                <span>•</span>
                <span>{t("dashboard.privateFooter")}</span>
              </div>

              <p>
                {t("dashboard.disclaimer")}
              </p>
            </footer>
          </div>
      </div>
    </main>
  );
}
