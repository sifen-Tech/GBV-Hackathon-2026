import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import AdminSidebar from "./AdminSidebar";
import LanguageSwitcher from "../LanguageSwitcher";
import QuickExit from "../QuickExit";

const adminTopLinks = [
  { labelKey: "admin.navigation.dashboard", path: "/admin/dashboard" },
  { labelKey: "admin.navigation.civicReports", path: "/admin/civic" },
  { labelKey: "admin.navigation.advisors", path: "/admin/advisors" },
  { labelKey: "admin.navigation.reviewers", path: "/admin/reviewers" },
];

export default function AdminLayout() {
  const { t } = useTranslation();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-transparent text-[#1E262C]">
      <AdminSidebar
        mobileMenuOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {mobileMenuOpen && (
        <button
          type="button"
          aria-label={t("admin.layout.closeNavigation")}
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-[#1E262C]/35 backdrop-blur-xs lg:hidden"
        />
      )}

      <main className="min-w-0 bg-transparent lg:ml-64">
        <header className="sticky top-0 z-30 px-4 pt-4 sm:px-6 lg:px-8">
          <div className="glass-nav mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                aria-label={t("admin.layout.openNavigation")}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#1E262C] transition hover:bg-white/40 lg:hidden"
              >
                <Menu size={21} aria-hidden="true" />
              </button>

              <NavLink
                to="/admin/dashboard"
                className="flex min-w-0 items-center gap-2.5 rounded-full pr-2"
              >
                <img
                  src="/safelink-logo.png"
                  alt={t("admin.brand.logoAlt")}
                  className="h-8 w-8 shrink-0 object-contain"
                />
                <span className="truncate text-base font-bold text-[#1E262C]">
                  SafeLink
                </span>
              </NavLink>
            </div>

            <nav
              aria-label={t("admin.navigation.label")}
              className="hidden items-center gap-1 md:flex"
            >
              {adminTopLinks.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                      isActive
                        ? "bg-white/55 text-[#1E262C] shadow-xs ring-1 ring-white/60"
                        : "text-[#3D4B56] hover:bg-white/35 hover:text-[#1E262C]"
                    }`
                  }
                >
                  {t(item.labelKey)}
                </NavLink>
              ))}
            </nav>

            <div className="flex items-center gap-2">
              <div className="hidden sm:block">
                <LanguageSwitcher inline />
              </div>
              <QuickExit inline />
            </div>
          </div>
        </header>

        <Outlet />
      </main>
    </div>
  );
}
