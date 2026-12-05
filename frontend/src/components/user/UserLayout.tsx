import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Menu } from "lucide-react";
import QuickExit from "../QuickExit";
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
    <div className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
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
          className="fixed inset-0 z-40 bg-[#173B28]/35 lg:hidden"
        />
      )}

      <div className="min-w-0 lg:ml-[230px]">
        {logoutError && (
          <p role="alert" className="bg-red-50 px-4 py-2 text-sm text-red-700">
            Unable to securely log out. Please check your connection and try again.
          </p>
        )}
        <header className="border-b border-[#DCE8D9] bg-white px-4 py-4 sm:px-5 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              ref={menuTriggerRef}
              aria-label={t("common.openNavigation")}
              aria-expanded={mobileMenuOpen}
              aria-controls="user-dashboard-sidebar"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-2 text-[#176B3A] transition hover:bg-[#F4F7F2]"
            >
              <Menu size={22} />
            </button>
            <img
              src="/safelink-logo.png"
              alt="SafeLink logo"
              className="h-9 w-auto object-contain"
            />
            <QuickExit />
          </div>
        </header>
        <Outlet />
      </div>
      <FloatingRagAdvisor />
    </div>
  );
}
