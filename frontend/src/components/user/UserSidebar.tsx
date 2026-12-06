import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BookOpen,
  Bookmark,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Scale,
  ShieldAlert,
  User,
  X,
} from "lucide-react";
import LanguageSwitcher from "../LanguageSwitcher";

const navItems = [
  { label: "common.dashboard", path: "/user/dashboard", icon: LayoutDashboard },
  { label: "common.profile", path: "/user/profile", icon: User },
  { label: "common.advisorChat", path: "/user/dashboard/chat", icon: MessageCircle },
  { label: "common.savedInformation", path: "/user/saved-info", icon: Bookmark },
  { label: "report.nav.reportGbv", path: "/user/report", icon: ShieldAlert },
  { label: "report.myReports.title", path: "/user/reports", icon: FileCheck2 },
  { label: "common.awareness", path: "/awareness", icon: BookOpen },
  { label: "common.reportInjustice", path: "/report-injustice", icon: ShieldAlert },
  { label: "common.justiceAccountability", path: "/justice", icon: Scale },
];

type UserSidebarProps = {
  mobileMenuOpen: boolean;
  unreadMessages: number;
  unreadReportUpdates?: number;
  onClose: () => void;
  onLogout: () => void;
};

export default function UserSidebar({
  mobileMenuOpen,
  unreadMessages,
  unreadReportUpdates = 0,
  onClose,
  onLogout,
}: UserSidebarProps) {
  const { t } = useTranslation();
  return (
    <aside
      id="user-dashboard-sidebar"
      aria-label={t("common.dashboardNavigation")}
      className={`${
        mobileMenuOpen
          ? "fixed inset-y-0 left-0 z-50 flex w-[min(85vw,280px)] shadow-2xl lg:z-30 lg:w-[248px] lg:shadow-none"
          : "fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:flex"
      } shrink-0 flex-col overflow-y-auto border-r border-white/40 bg-white/25 backdrop-blur-[20px]`}
    >
      <div className="flex items-center justify-between px-5 pb-6 pt-7">
        <NavLink
          to="/user/dashboard"
          onClick={onClose}
          className="flex items-center gap-3 rounded-2xl"
        >
          <img
            src="/safelink-logo.png"
            alt={t("common.logoAlt")}
            className="h-auto w-10 object-contain"
          />
          <span className="text-left">
            <span className="block text-[19px] font-bold leading-none text-[#1E262C]">
              SafeLink
            </span>
            <span className="mt-1 block text-[8px] font-semibold tracking-[0.18em] text-[#495863]">
              {t("common.privateSupport")}
            </span>
          </span>
        </NavLink>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("common.closeNavigation")}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#3D4B56] transition hover:bg-white/40 hover:text-[#1E262C] lg:hidden"
        >
          <X size={20} />
        </button>
      </div>

      <nav className="flex-1 px-3.5">
        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[#495863]">
          {t("dashboard.privateSpace")}
        </p>
        {navItems.map(({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end
            onClick={onClose}
            className={({ isActive }) =>
              `mt-1.5 flex min-h-[44px] w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm transition ${
                isActive
                  ? "border border-[#7FFFD4]/70 bg-white/45 font-semibold text-[#1E262C] shadow-[0_0_14px_rgba(92,225,230,0.28)]"
                  : "text-[#2D3942] hover:bg-white/30 hover:text-[#1E262C]"
              }`
            }
          >
            <Icon size={18} />
            <span className="flex-1 text-left">{t(label)}</span>
            {label === "common.advisorChat" && unreadMessages > 0 && (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#1E262C] px-1.5 text-[10px] font-bold text-[#7FFFD4]">
                {unreadMessages > 9 ? "9+" : unreadMessages}
              </span>
            )}
            {label === "report.myReports.title" && unreadReportUpdates > 0 && (
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#1E262C] px-1.5 text-[10px] font-bold text-[#7FFFD4]">
                {unreadReportUpdates > 9 ? "9+" : unreadReportUpdates}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="px-4 pb-6 pt-4">
        <div className="mb-3 sm:hidden">
          <LanguageSwitcher inline />
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="glass-pill-secondary w-full gap-2.5 px-4 py-2.5 text-sm font-semibold text-[#1E262C]"
        >
          <LogOut size={16} aria-hidden="true" />
          <span>{t("common.logOut")}</span>
        </button>
      </div>
    </aside>
  );
}
