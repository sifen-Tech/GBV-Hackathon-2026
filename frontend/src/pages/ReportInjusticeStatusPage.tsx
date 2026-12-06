import { useCallback, useEffect, useState, FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle, Search, ShieldCheck } from "lucide-react";
import { API_BASE_URL, CivicReportStatus } from "../features/civic/constants";
import TranslatedText from "../features/civic/TranslatedText";
import "../features/civic/civic.css";

interface StatusResult {
  refCode: string;
  status: CivicReportStatus;
  reviewerNote: string | null;
  updatedAt: string;
}

export default function ReportInjusticeStatusPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const [refCode, setRefCode] = useState(searchParams.get("ref") || "");
  const [result, setResult] = useState<StatusResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const lookup = useCallback(
    async (code: string) => {
      const trimmed = code.trim().toUpperCase();
      if (!trimmed) return;
      setLoading(true);
      setError("");
      setResult(null);
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/civic/reports/${encodeURIComponent(trimmed)}`,
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || t("member4.status.notFound"));
        }
        setResult(data as StatusResult);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : t("member4.status.notFound"),
        );
      } finally {
        setLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    const initialRef = searchParams.get("ref");
    if (initialRef) {
      void lookup(initialRef);
    }
  }, [lookup, searchParams]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void lookup(refCode);
  }

  return (
    <main className="civic-scope min-h-screen bg-transparent px-4 py-8 text-[#1E262C] sm:px-6 lg:px-10">
      <div className="mx-auto max-w-2xl">
        <nav
          aria-label="Status navigation"
          className="mb-6 flex flex-wrap items-center justify-between gap-2"
        >
          <Link
            to="/report-injustice"
            className="glass-pill-secondary min-h-[44px] px-4 py-2 text-xs"
          >
            {t("member4.status.newReportLink")}
          </Link>
          <Link
            to="/justice"
            className="glass-pill-secondary min-h-[44px] px-4 py-2 text-xs"
          >
            {t("member4.report.justiceLink")}
          </Link>
        </nav>

        <section className="glass-card p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[#1E262C]">
                {t("member4.status.title")}
              </h1>
              <p className="mt-1 text-sm text-[#3D4B56]">
                {t("member4.status.subtitle")}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mt-6 flex flex-col gap-3 sm:flex-row"
          >
            <input
              type="text"
              required
              aria-label={t("member4.status.placeholder")}
              placeholder={t("member4.status.placeholder")}
              value={refCode}
              onChange={(e) => setRefCode(e.target.value)}
              className="glass-input min-h-[44px] flex-1 px-4 py-2.5 font-mono text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="civic-btn civic-btn-primary px-6 py-2.5 text-sm"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {loading
                ? t("member4.status.checkingBtn")
                : t("member4.status.checkBtn")}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2 rounded-2xl border border-red-300/70 bg-red-50/80 px-4 py-3 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="glass-subcard mt-6 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-[#1E262C]">
                  {result.refCode}
                </span>
                <span className="rounded-full border border-[#7FFFD4]/60 bg-white/45 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#1E262C]">
                  {t(`member4.statuses.${result.status}`)}
                </span>
              </div>
              <div className="mt-4 border-t border-white/35 pt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#495863]">
                  {t("member4.status.reviewerNoteLabel")}
                </p>
                <div className="mt-1 text-sm text-[#1E262C]">
                  {result.reviewerNote ? (
                    <TranslatedText text={result.reviewerNote} />
                  ) : (
                    t("member4.status.noNoteYet")
                  )}
                </div>
                <p className="mt-3 text-xs text-[#495863]">
                  {t("member4.status.lastUpdated", {
                    date: new Date(result.updatedAt).toLocaleString(),
                  })}
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
