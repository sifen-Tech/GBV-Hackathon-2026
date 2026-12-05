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
    <main className="civic-scope min-h-screen bg-[#FAFBF7] px-4 py-8 text-[#173B28] sm:px-6 lg:px-10">
      <div className="mx-auto max-w-2xl">
        <nav
          aria-label="Status navigation"
          className="mb-6 flex flex-wrap items-center justify-between gap-2"
        >
          <Link
            to="/report-injustice"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
          >
            {t("member4.status.newReportLink")}
          </Link>
          <Link
            to="/justice"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
          >
            {t("member4.report.justiceLink")}
          </Link>
        </nav>

        <section className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] text-[#176B3A]">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[#173B28]">
                {t("member4.status.title")}
              </h1>
              <p className="mt-1 text-sm text-[#55705D]">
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
              className="min-h-[44px] flex-1 rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 font-mono text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            />
            <button
              type="submit"
              disabled={loading}
              className="civic-btn civic-btn-primary px-5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E] focus:ring-offset-2"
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
              className="mt-5 flex items-start gap-2 rounded-xl border-2 border-[#E8CFC5] bg-[#FFF7F3] px-4 py-3 text-sm text-[#844431]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="mt-6 rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold text-[#173B28]">
                  {result.refCode}
                </span>
                <span className="rounded-full border border-[#C8DDC2] bg-[#E7F1E3] px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#176B3A]">
                  {t(`member4.statuses.${result.status}`)}
                </span>
              </div>
              <div className="mt-4 border-t border-[#DCE9D8] pt-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                  {t("member4.status.reviewerNoteLabel")}
                </p>
                <div className="mt-1 text-sm text-[#244C33]">
                  {result.reviewerNote ? (
                    <TranslatedText text={result.reviewerNote} />
                  ) : (
                    t("member4.status.noNoteYet")
                  )}
                </div>
                <p className="mt-3 text-xs text-[#55705D]">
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
