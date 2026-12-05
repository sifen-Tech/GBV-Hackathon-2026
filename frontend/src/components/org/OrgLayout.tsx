import { useEffect, useState } from "react";
import { Building2, Menu } from "lucide-react";
import { Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import OrgSidebar from "./OrgSidebar";

export default function OrgLayout() {
  const { t } = useTranslation();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <OrgSidebar
        mobileMenuOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      {mobileMenuOpen && (
        <button
          type="button"
          aria-label={t("admin.layout.closeNavigation")}
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-[#173B28]/35 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <main className="min-w-0 bg-[#FAFBF7] lg:ml-64">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#DCE9D8] bg-[#FAFBF7]/95 px-4 py-3 backdrop-blur-md sm:px-6 lg:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#E7F1E3] text-[#176B3A]">
              <Building2 size={18} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#173B28]">
                SafeLink
              </p>
              <p className="text-[11px] text-[#718575]">
                {t("org.brand.workspace")}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label={t("admin.layout.openNavigation")}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#176B3A] transition hover:bg-[#E7F1E3]"
          >
            <Menu size={21} aria-hidden="true" />
          </button>
        </header>

        <Outlet />
      </main>
    </div>
  );
}
