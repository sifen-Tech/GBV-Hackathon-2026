import { NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Home,
  MessageSquare,
  MessageCircle,
  Diamond,
  User,
  LogOut,
  X,
} from "lucide-react";
import { useVoiceRecorder } from "../../context/VoiceRecorderContext";
import { clearVoiceNoticeForRole } from "../voice/VoiceNoticeModal";
import { logoutUnified } from "../../api/authApi";
import LanguageSwitcher from "../LanguageSwitcher";

type AdvisorSidebarProps = {
  mobileMenuOpen: boolean;
  onClose: () => void;
};

const navigationLinks = [
  {
    label: "dashboard",
    path: "/advisor/dashboard",
    icon: Home,
  },
  {
    label: "userConversations",
    path: "/advisor",
    icon: MessageSquare,
    end: true,
  },
  {
    label: "adminChat",
    path: "/advisor/messages",
    icon: MessageCircle,
  },
  {
    label: "awareness",
    path: "/advisor/awareness",
    icon: Diamond,
  },
  {
    label: "profile",
    path: "/advisor/profile",
    icon: User,
  },
];

export default function AdvisorSidebar({
  mobileMenuOpen,
  onClose,
}: AdvisorSidebarProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { cancelRecording } = useVoiceRecorder();

  async function handleLogout() {
    cancelRecording();
    clearVoiceNoticeForRole("advisor");
    await logoutUnified();
    onClose();
    navigate("/login", { replace: true });
  }

  return (
    <aside
      aria-label={t("advisorPortal.sidebar.navigation")}
      className={`fixed inset-y-0 left-0 z-50 h-screen flex-col overflow-y-auto border-r border-white/40 bg-white/25 px-4 py-6 backdrop-blur-[20px] transition-transform duration-200 lg:w-[248px] lg:translate-x-0 ${
        mobileMenuOpen
          ? "flex w-[min(85vw,300px)] shadow-2xl lg:w-[248px]"
          : "hidden w-[248px] lg:flex"
      }`}
    >
      {/* SafeLink logo and brand */}
      <div className="mb-7 px-2 pt-1">
        <button
          type="button"
          onClick={() => {
            navigate("/advisor/dashboard");
            onClose();
          }}
          className="flex items-center gap-3 rounded-2xl text-left"
          aria-label={t("advisorPortal.sidebar.goToDashboard")}
        >
          <img
            src="/safelink-logo.png"
            alt={t("advisorPortal.sidebar.logoAlt")}
            className="h-auto w-10 shrink-0 object-contain"
          />

          <span className="min-w-0">
            <span className="block text-[19px] font-bold leading-none text-[#1E262C]">
              SafeLink
            </span>
            <span className="mt-1.5 block text-[8px] font-semibold tracking-[0.18em] text-[#495863]">
              {t("advisorPortal.common.privateSupport")}
            </span>
          </span>
        </button>
      </div>

      <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[#495863]">
        {t("advisorPortal.sidebar.yourSpace")}
      </p>

      {/* Navigation */}
      <nav className="flex-1 space-y-1.5" aria-label={t("advisorPortal.sidebar.menu")}>
        {navigationLinks.map((link) => {
          const Icon = link.icon;

          return (
            <NavLink
              key={link.path}
              to={link.path}
              end={link.end ?? false}
              onClick={onClose}
              className={({ isActive }) =>
                `flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition-colors ${
                  isActive
                    ? "border border-[#7FFFD4]/70 bg-white/45 font-semibold text-[#1E262C] shadow-[0_0_14px_rgba(92,225,230,0.28)]"
                    : "text-[#2D3942] hover:bg-white/30 hover:text-[#1E262C]"
                }`
              }
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{t(`advisorPortal.sidebar.links.${link.label}`)}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Session note and logout */}
      <div className="mt-8 border-t border-white/35 pt-4">
        <div className="mb-3 sm:hidden">
          <LanguageSwitcher inline />
        </div>
        <div className="mb-3 flex items-center gap-2 px-3 text-xs text-[#3D4B56]">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#5CE1E6] shadow-[0_0_8px_#5CE1E6]" />
          {t("advisorPortal.sidebar.workspace")}
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="glass-pill-secondary w-full gap-2.5 px-4 py-2.5 text-sm font-semibold text-[#1E262C]"
        >
          <LogOut size={17} strokeWidth={1.8} />
          <span>{t("advisorPortal.sidebar.logout")}</span>
        </button>
      </div>

      {/* Close button on mobile */}
      <button
        type="button"
        onClick={onClose}
        aria-label={t("advisorPortal.sidebar.closeNavigation")}
        className="absolute right-3 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full text-[#3D4B56] transition hover:bg-white/40 hover:text-[#1E262C] lg:hidden"
      >
        <X size={18} />
      </button>
    </aside>
  );
}
