import {
  BarChart3,
  Building2,
  ChevronRight,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MailPlus,
  Settings,
  X,
} from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { logoutUnified } from "../../api/authApi";

type OrgSidebarProps = {
  mobileMenuOpen: boolean;
  onClose: () => void;
};

const navItems = [
  {
    labelKey: "org.nav.overview",
    path: "/org/dashboard",
    icon: LayoutDashboard,
    end: true,
  },
  {
    labelKey: "org.nav.invitations",
    path: "/org/dashboard/invitations",
    icon: MailPlus,
    end: false,
  },
  {
    labelKey: "org.nav.billing",
    path: "/org/dashboard/billing",
    icon: CreditCard,
    end: false,
  },
  {
    labelKey: "org.nav.statistics",
    path: "/org/dashboard/statistics",
    icon: BarChart3,
    end: false,
  },
  {
    labelKey: "org.nav.training",
    path: "/org/dashboard/training",
    icon: GraduationCap,
    end: false,
  },
  {
    labelKey: "org.nav.settings",
    path: "/org/dashboard/settings",
    icon: Settings,
    end: false,
  },
];

export default function OrgSidebar({
  mobileMenuOpen,
  onClose,
}: OrgSidebarProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const handleLogout = async () => {
    await logoutUnified();
    onClose();
    navigate("/login", { replace: true });
  };

  return (
    <aside
      aria-label={t("org.nav.sidebar")}
      className={`${
        mobileMenuOpen
          ? "fixed inset-y-0 left-0 z-50 flex w-[min(18rem,88vw)] shadow-xl"
          : "fixed inset-y-0 left-0 z-30 hidden w-64 lg:flex"
      } h-screen shrink-0 flex-col overflow-y-auto border-r border-[#DCE9D8] bg-white text-[#173B28]`}
    >
      <div className="flex items-center justify-between border-b border-[#E5ECE2] px-5 py-6 sm:px-6">
        <button
          type="button"
          onClick={() => {
            navigate("/org/dashboard");
            onClose();
          }}
          className="flex min-w-0 items-center gap-3 rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#E7F1E3] text-[#176B3A]">
            <Building2 size={22} />
          </span>
          <span className="min-w-0">
            <span className="block text-xl font-semibold tracking-tight text-[#173B28]">
              SafeLink
            </span>
            <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#718575]">
              {t("org.brand.workspace")}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label={t("admin.layout.closeNavigation")}
          className="ml-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#55705D] transition hover:bg-[#E7F1E3] hover:text-[#176B3A] lg:hidden"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 px-4 py-6" aria-label={t("org.nav.label")}>
        <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#718575]">
          {t("org.brand.portal")}
        </p>

        <div className="space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  `group flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition ${
                    isActive
                      ? "bg-[#E7F1E3] font-semibold text-[#176B3A]"
                      : "font-medium text-[#55705D] hover:bg-[#F3F7F0] hover:text-[#176B3A]"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      size={18}
                      className={`shrink-0 ${
                        isActive
                          ? "text-[#176B3A]"
                          : "text-[#718575] group-hover:text-[#176B3A]"
                      }`}
                    />
                    <span className="min-w-0 flex-1">{t(item.labelKey)}</span>
                    {isActive && (
                      <ChevronRight size={15} className="shrink-0 text-[#2F8F4E]" />
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-[#E5ECE2] px-4 py-5">
        <button
          type="button"
          onClick={handleLogout}
          className="group inline-flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-3 text-left text-sm font-medium text-[#55705D] transition hover:bg-[#F3F7F0] hover:text-[#176B3A]"
        >
          <LogOut size={18} className="shrink-0 text-[#718575] group-hover:text-[#176B3A]" />
          {t("common.logOut")}
        </button>
      </div>
    </aside>
  );
}
