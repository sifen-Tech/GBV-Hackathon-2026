import {
  BookOpen,
  ChevronRight,
  Film,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  MessageSquareWarning,
  Megaphone,
  PhoneCall,
  Scale,
  Shield,
  ShieldCheck,
  UserCheck,
  UserRoundPlus,
  UsersRound,
  X,
} from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { logoutUnified } from "../../api/authApi";
import { useVoiceRecorder } from "../../context/VoiceRecorderContext";
import LanguageSwitcher from "../LanguageSwitcher";

type AdminSidebarProps = {
  mobileMenuOpen: boolean;
  onClose: () => void;
};

const navItems = [
  {
    labelKey: "admin.navigation.dashboard",
    path: "/admin/dashboard",
    icon: LayoutDashboard,
  },
  {
    labelKey: "admin.navigation.awareness",
    path: "/admin/awareness",
    icon: Megaphone,
  },
  {
    labelKey: "admin.navigation.koraVideos",
    path: "/admin/kora-videos",
    icon: Film,
  },
  {
    labelKey: "admin.navigation.createAdvisor",
    path: "/admin/advisors/create",
    icon: UserRoundPlus,
  },
  {
    labelKey: "admin.navigation.advisors",
    path: "/admin/advisors",
    icon: UsersRound,
  },
  {
    labelKey: "admin.navigation.createReviewer",
    path: "/admin/reviewers/create",
    icon: UserCheck,
  },
  {
    labelKey: "admin.navigation.reviewers",
    path: "/admin/reviewers",
    icon: ShieldCheck,
  },
  {
    labelKey: "admin.navigation.messages",
    path: "/admin/messages",
    icon: MessageSquare,
  },
  {
    labelKey: "admin.navigation.chatReports",
    path: "/admin/chat-reports",
    icon: MessageSquareWarning,
  },
  {
    labelKey: "admin.navigation.civicReports",
    path: "/admin/civic",
    icon: Shield,
  },
  {
    labelKey: "admin.navigation.justiceEntries",
    path: "/admin/justice",
    icon: Scale,
  },
  {
    labelKey: "admin.navigation.ragDocuments",
    path: "/admin/rag-documents",
    icon: BookOpen,
  },
  {
    labelKey: "admin.navigation.emergencyContacts",
    path: "/admin/emergency-contacts",
    icon: PhoneCall,
  },
];

export default function AdminSidebar({
  mobileMenuOpen,
  onClose,
}: AdminSidebarProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { cancelRecording } = useVoiceRecorder();

  const handleLogout = async () => {
    cancelRecording();
    await logoutUnified();
    onClose();
    navigate("/login", { replace: true });
  };

  return (
    <aside
      aria-label={t("admin.navigation.sidebar")}
      className={`${
        mobileMenuOpen
          ? "fixed inset-y-0 left-0 z-50 flex w-[min(18rem,88vw)] shadow-2xl"
          : "fixed inset-y-0 left-0 z-30 hidden w-64 lg:flex"
      } h-screen shrink-0 flex-col overflow-y-auto border-r border-white/40 bg-white/25 text-[#1E262C] backdrop-blur-[20px]`}
    >
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-white/35 px-5 py-6 sm:px-6">
        <button
          type="button"
          onClick={() => {
            navigate("/admin/dashboard");
            onClose();
          }}
          className="flex min-w-0 items-center gap-3 rounded-2xl text-left"
          aria-label={t("admin.navigation.goToDashboard")}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/40">
            <img
              src="/safelink-logo.png"
              alt={t("admin.brand.logoAlt")}
              className="h-full w-full object-contain"
            />
          </span>
          <span className="min-w-0">
            <span className="block text-xl font-bold tracking-tight text-[#1E262C]">
              SafeLink
            </span>
            <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#495863]">
              {t("admin.brand.privateSupport")}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label={t("admin.layout.closeNavigation")}
          className="ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#3D4B56] transition hover:bg-white/40 hover:text-[#1E262C] lg:hidden"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-4 py-6" aria-label={t("admin.navigation.label")}>
        <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#495863]">
          {t("admin.navigation.management")}
        </p>

        <div className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={onClose}
                className={({ isActive }) =>
                  `group flex min-h-11 items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition duration-150 ${
                    isActive
                      ? "border border-[#7FFFD4]/70 bg-white/45 font-semibold text-[#1E262C] shadow-[0_0_14px_rgba(92,225,230,0.28)]"
                      : "font-medium text-[#2D3942] hover:bg-white/30 hover:text-[#1E262C]"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      size={18}
                      strokeWidth={isActive ? 2.1 : 1.8}
                      className={`shrink-0 ${
                        isActive
                          ? "text-[#1E262C]"
                          : "text-[#495863] transition group-hover:text-[#1E262C]"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">{t(item.labelKey)}</span>
                    {isActive && (
                      <ChevronRight
                        size={15}
                        className="shrink-0 text-[#5CE1E6]"
                        aria-hidden="true"
                      />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Account and logout */}
      <div className="border-t border-white/35 px-4 py-5">
        <div className="mb-3 sm:hidden">
          <LanguageSwitcher inline />
        </div>
        <div className="mb-4 flex items-center gap-2.5 px-3">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#5CE1E6] shadow-[0_0_8px_#5CE1E6]" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#2D3942]">{t("admin.brand.workspace")}</p>
            <p className="mt-0.5 truncate text-xs text-[#495863]">
              {t("admin.navigation.manageSafeLink")}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="glass-pill-secondary w-full gap-2.5 px-4 py-2.5 text-sm font-semibold text-[#1E262C]"
        >
          <LogOut size={17} aria-hidden="true" />
          {t("admin.navigation.logOut")}
        </button>
      </div>
    </aside>
  );
}
