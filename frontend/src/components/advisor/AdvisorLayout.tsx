import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import AdvisorSidebar from "./AdvisorSidebar";
import LanguageSwitcher from "../LanguageSwitcher";
import QuickExit from "../QuickExit";

const advisorTopLinks = [
  { label: "dashboard", path: "/advisor/dashboard" },
  { label: "userConversations", path: "/advisor", end: true },
  { label: "adminChat", path: "/advisor/messages" },
  { label: "awareness", path: "/advisor/awareness" },
];

export default function AdvisorLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-transparent text-[#1E262C]">
      <AdvisorSidebar
        mobileMenuOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {mobileMenuOpen && (
        <button
          type="button"
          aria-label={t("advisorPortal.layout.closeNavigationOverlay")}
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-[#1E262C]/35 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Sidebar stays fixed; route content changes inside this area. */}
      <div className="min-h-screen min-w-0 lg:ml-[248px]">
        {/* Clean single-row glass top bar */}
        <header className="sticky top-0 z-30 px-4 pt-4 sm:px-6 lg:px-8">
          <div className="glass-nav mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                aria-label={t("advisorPortal.layout.openNavigation")}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#1E262C] transition hover:bg-white/40 lg:hidden"
              >
                <Menu size={21} />
              </button>

              <button
                type="button"
                onClick={() => navigate("/advisor/dashboard")}
                className="flex min-w-0 items-center gap-2.5 rounded-full pr-2 text-left"
                aria-label={t("advisorPortal.sidebar.goToDashboard")}
              >
                <img
                  src="/safelink-logo.png"
                  alt={t("advisorPortal.sidebar.logoAlt")}
                  className="h-8 w-8 shrink-0 object-contain"
                />
                <span className="min-w-0">
                  <span className="block text-base font-bold leading-tight text-[#1E262C]">
                    SafeLink
                  </span>
                </span>
              </button>
            </div>

            <nav
              aria-label={t("advisorPortal.sidebar.menu")}
              className="hidden items-center gap-1 md:flex"
            >
              {advisorTopLinks.map((link) => (
                <NavLink
                  key={link.path}
                  to={link.path}
                  end={link.end ?? false}
                  className={({ isActive }) =>
                    `rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                      isActive
                        ? "bg-white/55 text-[#1E262C] shadow-xs ring-1 ring-white/60"
                        : "text-[#3D4B56] hover:bg-white/35 hover:text-[#1E262C]"
                    }`
                  }
                >
                  {t(`advisorPortal.sidebar.links.${link.label}`)}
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

        <main className="min-h-[calc(100vh-76px)] min-w-0 bg-transparent lg:min-h-[calc(100vh-76px)]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
