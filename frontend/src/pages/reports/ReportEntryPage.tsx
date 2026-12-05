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
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-4xl px-4 py-7 sm:px-7 sm:py-9 lg:px-9">
        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
            {t("report.entry.eyebrow")}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#173B28] sm:text-3xl">
            {t("report.entry.title")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#607568] sm:text-base">
            {t("report.entry.subtitle")}
          </p>
        </header>

        <EmergencyDisclaimerBanner className="mb-7" />

        <div className="grid gap-5 md:grid-cols-2">
          {/* Urgent Report Card */}
          <section className="flex flex-col justify-between rounded-3xl border border-red-200 bg-white p-6 shadow-sm transition hover:border-red-300">
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700">
                <ShieldAlert size={24} aria-hidden="true" />
              </div>

              <span className="mt-4 inline-block rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-800">
                {t("report.entry.urgentBadge")}
              </span>

              <h2 className="mt-3 text-xl font-bold text-[#173B28]">
                {t("report.entry.urgentTitle")}
              </h2>

              <p className="mt-2 text-sm leading-6 text-[#607568]">
                {t("report.entry.urgentDescription")}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                navigate("/user/report/urgent", { state: { from: "/user/report" } })
              }
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-red-700 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-red-800"
            >
              <AlertCircle size={17} />
              <span>{t("report.entry.urgentAction")}</span>
              <ArrowRight size={16} />
            </button>
          </section>

          {/* Normal Report Card */}
          <section className="flex flex-col justify-between rounded-3xl border border-[#D5E5D1] bg-white p-6 shadow-sm transition hover:border-[#2F8F4E]">
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
                <ClipboardList size={24} aria-hidden="true" />
              </div>

              <span className="mt-4 inline-block rounded-full bg-[#E7F1E3] px-3 py-1 text-xs font-semibold text-[#176B3A]">
                {t("report.entry.normalBadge")}
              </span>

              <h2 className="mt-3 text-xl font-bold text-[#173B28]">
                {t("report.entry.normalTitle")}
              </h2>

              <p className="mt-2 text-sm leading-6 text-[#607568]">
                {t("report.entry.normalDescription")}
              </p>
            </div>

            <button
              type="button"
              onClick={() => navigate("/user/report/screen")}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#176B3A] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#2F8F4E]"
            >
              <span>{t("report.entry.normalAction")}</span>
              <ArrowRight size={16} />
            </button>
          </section>
        </div>

        {/* My Reports quick access */}
        <section className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#DCE8D9] bg-[#E7F1E3]/60 p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#176B3A]">
              <FileCheck2 size={20} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#173B28]">
                {t("report.entry.myReportsTitle")}
              </h3>
              <p className="mt-0.5 text-xs text-[#607568]">
                {t("report.entry.myReportsDescription")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate("/user/reports")}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#C8DDC2] bg-white px-4 py-2.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#FAFBF7]"
          >
            <span>{t("report.myReports.title")}</span>
            <ArrowRight size={14} />
          </button>
        </section>
      </div>
    </main>
  );
}
