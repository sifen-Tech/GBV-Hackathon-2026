import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  ArrowRight,
  ClipboardList,
  FileCheck2,
  ShieldAlert,
} from "lucide-react";
import EmergencyDisclaimerBanner from "../../components/reports/EmergencyDisclaimerBanner";

export default function ReportEntryPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-7 sm:py-10 lg:px-9">
        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#3D4B56]">
            {t("report.entry.eyebrow")}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1E262C] sm:text-3xl">
            {t("report.entry.title")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#3D4B56] sm:text-base">
            {t("report.entry.subtitle")}
          </p>
        </header>

        <EmergencyDisclaimerBanner className="mb-8" />

        <div className="grid gap-6 md:grid-cols-2">
          {/* Urgent Report Card */}
          <section className="glass-card flex flex-col justify-between border-red-300/60 p-7 transition hover:border-red-400/80">
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50/80 text-red-700">
                <ShieldAlert size={24} aria-hidden="true" />
              </div>

              <span className="mt-4 inline-block rounded-full bg-red-50/80 px-3 py-1 text-xs font-semibold text-red-900">
                {t("report.entry.urgentBadge")}
              </span>

              <h2 className="mt-3 text-xl font-bold text-[#1E262C]">
                {t("report.entry.urgentTitle")}
              </h2>

              <p className="mt-2 text-sm leading-6 text-[#3D4B56]">
                {t("report.entry.urgentDescription")}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                navigate("/user/report/urgent", { state: { from: "/user/report" } })
              }
              className="mt-6 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-red-700 px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(185,28,28,0.24)] transition hover:bg-red-800"
            >
              <AlertCircle size={17} />
              <span>{t("report.entry.urgentAction")}</span>
              <ArrowRight size={16} />
            </button>
          </section>

          {/* Normal Report Card */}
          <section className="glass-card flex flex-col justify-between p-7 transition hover:border-[#5CE1E6]/70">
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
                <ClipboardList size={24} aria-hidden="true" />
              </div>

              <span className="mt-4 inline-block rounded-full border border-white/50 bg-white/40 px-3 py-1 text-xs font-semibold text-[#1E262C]">
                {t("report.entry.normalBadge")}
              </span>

              <h2 className="mt-3 text-xl font-bold text-[#1E262C]">
                {t("report.entry.normalTitle")}
              </h2>

              <p className="mt-2 text-sm leading-6 text-[#3D4B56]">
                {t("report.entry.normalDescription")}
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate("/user/report/screen")}
              className="glass-pill-glow mt-6 w-full gap-2 px-5 py-3 text-sm"
            >
              <span>{t("report.entry.normalAction")}</span>
              <ArrowRight size={16} className="text-[#7FFFD4]" />
            </button>
          </section>
        </div>

        {/* My Reports quick access */}
        <section className="glass-card mt-8 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/50 bg-white/45 text-[#1E262C]">
              <FileCheck2 size={20} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1E262C]">
                {t("report.entry.myReportsTitle")}
              </h3>
              <p className="mt-0.5 text-xs text-[#3D4B56]">
                {t("report.entry.myReportsDescription")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate("/user/reports")}
            className="glass-pill-secondary shrink-0 gap-2 px-5 py-2.5 text-xs"
          >
            <span>{t("report.myReports.title")}</span>
            <ArrowRight size={14} />
          </button>
        </section>
      </div>
    </main>
  );
}
