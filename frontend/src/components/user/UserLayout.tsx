import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Menu } from "lucide-react";
import QuickExit from "../QuickExit";
import LanguageSwitcher from "../LanguageSwitcher";
import { getUserConversations } from "../../api/conversationApi";
import { fetchSurvivorNotifications } from "../../api/reportApi";
import UserSidebar from "./UserSidebar";
import FloatingRagAdvisor from "../rag/FloatingRagAdvisor";
import { getSafelinkId } from "../../services/session";
import { logoutSession } from "../../api/sessionApi";
import { logoutUnified } from "../../api/authApi";
import { useVoiceRecorder } from "../../context/VoiceRecorderContext";
import { clearVoiceNoticeForRole } from "../voice/VoiceNoticeModal";

function readSessionId(): string | null {
  const savedSession = localStorage.getItem("safelink_session");
  if (!savedSession) return null;

  try {
    return JSON.parse(savedSession)?.safelink_id ?? null;
  } catch (error) {
    console.error("Unable to read saved session:", error);
    return null;
  }
}

const topNavLinks = [
  { label: "common.dashboard", path: "/user/dashboard" },
  { label: "report.nav.reportGbv", path: "/user/report" },
  { label: "common.advisorChat", path: "/user/dashboard/chat" },
  { label: "common.awareness", path: "/awareness" },
];

export default function UserLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const wasMenuOpen = useRef(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [logoutError, setLogoutError] = useState(false);
  const [unreadReportUpdates, setUnreadReportUpdates] = useState(0);
  const { cancelRecording } = useVoiceRecorder();
  const hasSession = Boolean(getSafelinkId());

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const sessionId = readSessionId();
    if (!sessionId) {
      setUnreadMessages(0);
      return;
    }

    let cancelled = false;
    const loadUnreadMessages = async () => {
      try {
        const conversations = await getUserConversations(sessionId);
        const unreadCount = conversations.reduce(
          (total, conversation) =>
            total +
            conversation.messages.filter(
              (message) =>
                message.sender === "advisor" &&
                !message.deleted &&
                !message.seen_at,
            ).length,
          0,
        );

        if (!cancelled) setUnreadMessages(unreadCount);

        const notif = await fetchSurvivorNotifications().catch(() => null);
        if (!cancelled && notif) {
          setUnreadReportUpdates(notif.unread_count || 0);
        }
      } catch (error) {
        console.error("Unable to load unread messages:", error);
      }
    };

    loadUnreadMessages();
    const interval = window.setInterval(loadUnreadMessages, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) {
      if (wasMenuOpen.current) {
        wasMenuOpen.current = false;
        menuTriggerRef.current?.focus();
      }
      return;
    }

    wasMenuOpen.current = true;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  const handleLogout = async () => {
    setLogoutError(false);
    try {
      await logoutSession();
    } catch {
      // Survivors signed in via /api/auth/login do not hold legacy session CSRF cookies.
    }

    cancelRecording();
    const sessionId = readSessionId();
    if (sessionId) {
      clearVoiceNoticeForRole("user", sessionId);
    }
    try {
      await logoutUnified();
    } catch (error) {
      console.error("Unable to securely log out the SafeLink session:", error);
      setLogoutError(true);
      return;
    }
    setMobileMenuOpen(false);
    navigate("/login", { replace: true });
  };

  if (!hasSession) return <Outlet />;

  return (
    <div className="min-h-screen bg-transparent text-[#1E262C]">
      <UserSidebar
        mobileMenuOpen={mobileMenuOpen}
        unreadMessages={unreadMessages}
        unreadReportUpdates={unreadReportUpdates}
        onClose={() => setMobileMenuOpen(false)}
        onLogout={handleLogout}
      />

      {mobileMenuOpen && (
        <button
          type="button"
          aria-label={t("common.closeNavigation")}
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-[#1E262C]/35 backdrop-blur-xs lg:hidden"
        />
      )}

      <div className="min-w-0 lg:ml-[248px]">
        {logoutError && (
          <p role="alert" className="mx-4 mt-3 rounded-2xl border border-red-300/60 bg-red-50/80 px-4 py-2.5 text-sm text-red-800 backdrop-blur-md">
            Unable to securely log out. Please check your connection and try again.
          </p>
        )}

        {/* Clean single-row glass top bar */}
        <header className="sticky top-0 z-30 px-4 pt-4 sm:px-7 lg:px-9">
          <div className="glass-nav mx-auto flex max-w-[1180px] items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
            {/* Left: Mobile menu button + Logo */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                ref={menuTriggerRef}
                aria-label={t("common.openNavigation")}
                aria-expanded={mobileMenuOpen}
                aria-controls="user-dashboard-sidebar"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#1E262C] transition hover:bg-white/40 lg:hidden"
              >
                <Menu size={21} />
              </button>

              <NavLink
                to="/user/dashboard"
                className="flex items-center gap-2.5 rounded-full pr-2"
              >
                <img
                  src="/safelink-logo.png"
                  alt="SafeLink logo"
                  className="h-8 w-8 object-contain"
                />
                <span className="text-base font-bold tracking-tight text-[#1E262C]">
                  SafeLink
                </span>
              </NavLink>
            </div>

            {/* Center: Minimal centered navigation links */}
            <nav
              aria-label={t("common.dashboardNavigation")}
              className="hidden items-center gap-1 md:flex"
            >
              {topNavLinks.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/user/dashboard"}
                  className={({ isActive }) =>
                    `rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                      isActive
                        ? "bg-white/55 text-[#1E262C] shadow-xs ring-1 ring-white/60"
                        : "text-[#3D4B56] hover:bg-white/35 hover:text-[#1E262C]"
                    }`
                  }
                >
                  {t(item.label)}
                </NavLink>
              ))}
            </nav>

            {/* Right: Language switcher + Dark #1E262C Quick Exit pill */}
            <div className="flex items-center gap-2">
              <div className="hidden sm:block">
                <LanguageSwitcher inline />
              </div>
              <QuickExit inline />
            </div>
          </div>
        </header>

        <Outlet />
      </div>
      <FloatingRagAdvisor />
    </div>
  );
}
