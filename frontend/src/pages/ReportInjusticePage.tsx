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
    <main className="civic-scope min-h-screen bg-transparent px-4 py-8 text-[#1E262C] sm:px-6 lg:px-10">
      <div className="mx-auto max-w-3xl">
        <nav
          aria-label="Civic navigation"
          className="mb-6 flex flex-wrap items-center justify-between gap-2"
        >
          <Link
            to={getAuthRole() === "survivor" ? "/user/dashboard" : "/"}
            className="glass-pill-secondary min-h-[44px] px-4 py-2 text-xs"
          >
            &larr; {t("member4.nav.backHome")}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/report-injustice/status"
              className="glass-pill-secondary min-h-[44px] gap-1.5 px-4 py-2 text-xs"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              {t("member4.report.checkStatusLink")}
            </Link>
            <Link
              to="/justice"
              className="glass-pill-secondary min-h-[44px] px-4 py-2 text-xs"
            >
              {t("member4.report.justiceLink")}
            </Link>
          </div>
        </nav>

        <section className="glass-card overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#7FFFD4] to-[#5CE1E6]" />
          <div className="p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
                <ShieldCheck className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold text-[#1E262C]">
                  {t("member4.report.title")}
                </h1>
                <p className="mt-1 text-sm leading-6 text-[#3D4B56]">
                  {t("member4.report.subtitle")}
                </p>
              </div>
            </div>

            {submittedRef && (
              <div className="glass-subcard mt-6 border-[#7FFFD4]/70 p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#5CE1E6]"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="font-semibold text-[#1E262C]">
                      {t("member4.report.successTitle")}
                    </h2>
                    <p className="mt-1 text-sm text-[#3D4B56]">
                      {t("member4.report.successBody")}
                    </p>
                    <p className="mt-2 inline-block rounded-xl border border-white/50 bg-white/55 px-3 py-1.5 font-mono text-base font-bold text-[#1E262C]">
                      {submittedRef}
                    </p>
                    <div className="mt-3">
                      <Link
                        to={`/report-injustice/status?ref=${encodeURIComponent(submittedRef)}`}
                        className="inline-flex min-h-[44px] items-center text-sm font-semibold text-[#1E262C] underline"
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
                className="mt-5 flex items-start gap-2 rounded-2xl border border-red-300/70 bg-red-50/80 px-4 py-3 text-sm text-red-900"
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
                    className="block text-sm font-medium text-[#1E262C]"
                  >
                    {t("member4.report.categoryLabel")}
                  </label>
                  <select
                    id="civic-category"
                    value={category}
                    onChange={(e) =>
                      setCategory(e.target.value as CivicReportCategory)
                    }
                    className="glass-input mt-1.5 min-h-[44px] w-full px-3.5 py-2.5 text-sm"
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
                    className="block text-sm font-medium text-[#1E262C]"
                  >
                    {t("member4.report.dateLabel")}
                  </label>
                  <input
                    id="civic-date"
                    type="date"
                    required
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="glass-input mt-1.5 min-h-[44px] w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="civic-region"
                  className="block text-sm font-medium text-[#1E262C]"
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
                  className="glass-input mt-1.5 min-h-[44px] w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="civic-description"
                  className="block text-sm font-medium text-[#1E262C]"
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
                  className="glass-input w-full px-3.5 py-2.5 text-sm"
                />
                <DictationButton
                  value={description}
                  onChange={setDescription}
                  disabled={submitting}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#1E262C]">
                  {t("member4.report.evidenceLabel")}
                </label>
                <label className="glass-subcard mt-1.5 flex min-h-[44px] cursor-pointer items-center gap-3 border-dashed px-4 py-3 text-sm text-[#3D4B56] hover:bg-white/45">
                  <FileUp className="h-5 w-5 shrink-0 text-[#1E262C]" aria-hidden="true" />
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

              <label className="glass-subcard flex min-h-[44px] cursor-pointer items-start gap-3 p-4">
                <input
                  type="checkbox"
                  checked={anonymous}
                  onChange={(e) => setAnonymous(e.target.checked)}
                  className="mt-1 h-5 w-5 rounded accent-[#1E262C]"
                />
                <span className="text-sm text-[#2D3942]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E262C]">
                    <Lock className="h-3.5 w-3.5 text-[#1E262C]" aria-hidden="true" />
                    {t("member4.report.anonymousTitle")}
                  </span>
                  <span className="mt-0.5 block text-xs text-[#495863]">
                    {t("member4.report.anonymousHelp")}
                  </span>
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="civic-btn civic-btn-primary w-full px-5 py-3 text-sm"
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
