import { useState, FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Lock,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  API_BASE_URL,
  CIVIC_REPORT_CATEGORIES,
  CivicReportCategory,
} from "../features/civic/constants";
import DictationButton from "../features/civic/DictationButton";
import { getAuthRole, getAuthToken } from "../services/auth";
import "../features/civic/civic.css";

export default function ReportInjusticePage() {
  const { t, i18n } = useTranslation();
  const [category, setCategory] = useState<CivicReportCategory>("bribery");
  const [region, setRegion] = useState("");
  const [incidentDate, setIncidentDate] = useState("");
  const [description, setDescription] = useState("");
  const [anonymous, setAnonymous] = useState(true);
  const [file, setFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedRef, setSubmittedRef] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append("category", category);
      formData.append("region", region.trim());
      formData.append("incidentDate", incidentDate);
      formData.append("description", description.trim());
      formData.append("anonymous", String(anonymous));
      formData.append("originalLanguage", i18n.language || "en");
      if (file) {
        formData.append("evidence", file);
      }

      const headers: Record<string, string> = {};
      if (!anonymous) {
        const token = getAuthToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch(`${API_BASE_URL}/api/civic/reports`, {
        method: "POST",
        headers,
        body: formData,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || t("member4.report.submitError"));
      }

      setSubmittedRef(data.refCode);
      setRegion("");
      setIncidentDate("");
      setDescription("");
      setFile(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.report.submitError"),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="civic-scope min-h-screen bg-[#FAFBF7] px-4 py-8 text-[#173B28] sm:px-6 lg:px-10">
      <div className="mx-auto max-w-3xl">
        <nav
          aria-label="Civic navigation"
          className="mb-6 flex flex-wrap items-center justify-between gap-2"
        >
          <Link
            to={getAuthRole() === "survivor" ? "/user/dashboard" : "/"}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
          >
            &larr; {t("member4.nav.backHome")}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/report-injustice/status"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              {t("member4.report.checkStatusLink")}
            </Link>
            <Link
              to="/justice"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            >
              {t("member4.report.justiceLink")}
            </Link>
          </div>
        </nav>

        <section className="overflow-hidden rounded-2xl border-2 border-[#DCE9D8] bg-white">
          <div className="h-1.5 bg-[#2F8F4E]" />
          <div className="p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] text-[#176B3A]">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold text-[#173B28]">
                  {t("member4.report.title")}
                </h1>
                <p className="mt-1 text-sm leading-6 text-[#55705D]">
                  {t("member4.report.subtitle")}
                </p>
              </div>
            </div>

            {submittedRef && (
              <div className="mt-6 rounded-xl border-2 border-[#2F8F4E] bg-[#E7F1E3] p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#176B3A]"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="font-semibold text-[#173B28]">
                      {t("member4.report.successTitle")}
                    </h2>
                    <p className="mt-1 text-sm text-[#244C33]">
                      {t("member4.report.successBody")}
                    </p>
                    <p className="mt-2 inline-block rounded-lg border border-[#C8DDC2] bg-white px-3 py-1.5 font-mono text-base font-bold text-[#176B3A]">
                      {submittedRef}
                    </p>
                    <div className="mt-3">
                      <Link
                        to={`/report-injustice/status?ref=${encodeURIComponent(submittedRef)}`}
                        className="inline-flex min-h-[44px] items-center text-sm font-semibold text-[#176B3A] underline focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                      >
                        {t("member4.report.trackNow")}
                      </Link>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-5 flex items-start gap-2 rounded-xl border-2 border-[#E8CFC5] bg-[#FFF7F3] px-4 py-3 text-sm text-[#844431]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="civic-category"
                    className="block text-sm font-medium text-[#173B28]"
                  >
                    {t("member4.report.categoryLabel")}
                  </label>
                  <select
                    id="civic-category"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as CivicReportCategory)
                    }
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                  >
                    {CIVIC_REPORT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {t(`member4.categories.${c}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="civic-date"
                    className="block text-sm font-medium text-[#173B28]"
                  >
                    {t("member4.report.dateLabel")}
                  </label>
                  <input
                    id="civic-date"
                    type="date"
                    required
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="civic-region"
                  className="block text-sm font-medium text-[#173B28]"
                >
                  {t("member4.report.regionLabel")}
                </label>
                <input
                  id="civic-region"
                  type="text"
                  required
                  maxLength={120}
                  placeholder={t("member4.report.regionPlaceholder")}
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="civic-description"
                  className="block text-sm font-medium text-[#173B28]"
                >
                  {t("member4.report.descriptionLabel")}
                </label>
                <textarea
                  id="civic-description"
                  required
                  rows={5}
                  minLength={10}
                  maxLength={4000}
                  placeholder={t("member4.report.descriptionPlaceholder")}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                />
                <DictationButton
                  value={description}
                  onChange={setDescription}
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#173B28]">
                  {t("member4.report.evidenceLabel")}
                </label>
                <label className="mt-1.5 flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-[#C8DDC2] bg-[#FAFBF7] px-4 py-3 text-sm text-[#55705D] hover:bg-[#E7F1E3]">
                  <FileUp className="h-5 w-5 shrink-0 text-[#176B3A]" aria-hidden="true" />
                  <span className="truncate">
                    {file ? file.name : t("member4.report.evidenceChoose")}
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] p-4">
                <input
                  type="checkbox"
                  checked={anonymous}
                  onChange={(e) => setAnonymous(e.target.checked)}
                  className="mt-1 h-5 w-5 rounded border-[#C8DDC2] text-[#2F8F4E] focus:ring-[#2F8F4E]"
                />
                <span className="text-sm text-[#244C33]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#173B28]">
                    <Lock className="h-3.5 w-3.5 text-[#176B3A]" aria-hidden="true" />
                    {t("member4.report.anonymousTitle")}
                  </span>
                  <span className="mt-0.5 block text-xs text-[#55705D]">
                    {t("member4.report.anonymousHelp")}
                  </span>
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="civic-btn civic-btn-primary w-full px-5 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E] focus:ring-offset-2"
              >
                {submitting
                  ? t("member4.report.submittingBtn")
                  : t("member4.report.submitBtn")}
              </button>
            </form>
          </div>
        </section>
      </div>
    </main>
  );
}
