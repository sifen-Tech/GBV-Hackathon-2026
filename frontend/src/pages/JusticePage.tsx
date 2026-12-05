import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ExternalLink, Scale, Search, ShieldCheck } from "lucide-react";
import { API_BASE_URL } from "../features/civic/constants";
import TranslatedText from "../features/civic/TranslatedText";
import { getAuthRole } from "../services/auth";
import "../features/civic/civic.css";

interface JusticeEntryItem {
  _id: string;
  title: string;
  summary: string;
  decision: string;
  sanction: string;
  category: string;
  decisionDate: string;
  officialSourceUrl: string;
  isDemo: boolean;
  hasPublicPhoto?: boolean;
  photoAlt?: string;
}

const CATEGORIES = [
  "all",
  "procurement",
  "public_funds",
  "administrative",
  "judicial",
];

export default function JusticePage() {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<JusticeEntryItem[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (category !== "all") params.set("category", category);
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await fetch(`${API_BASE_URL}/api/justice/entries${qs}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || t("member4.common.errorFallback"));
      }
      setEntries(data.entries || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    } finally {
      setLoading(false);
    }
  }, [category, query, t]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  return (
    <main className="civic-scope min-h-screen bg-[#FAFBF7] px-4 py-8 text-[#173B28] sm:px-6 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <nav
          aria-label="Justice navigation"
          className="mb-6 flex flex-wrap items-center justify-between gap-2"
        >
          <Link
            to={getAuthRole() === "survivor" ? "/user/dashboard" : "/"}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
          >
            &larr; SafeLink
          </Link>
          <Link
            to="/report-injustice"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
          >
            {t("member4.justice.reportLink")}
          </Link>
        </nav>

        <header className="overflow-hidden rounded-2xl border-2 border-[#DCE9D8] bg-white">
          <div className="h-1.5 bg-[#2F8F4E]" />
          <div className="p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] text-[#176B3A]">
                <Scale className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold text-[#173B28] sm:text-3xl">
                  {t("member4.justice.title")}
                </h1>
                <p className="mt-1 text-sm leading-6 text-[#55705D]">
                  {t("member4.justice.subtitle")}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#55705D]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label={t("member4.justice.searchPlaceholder")}
                  placeholder={t("member4.justice.searchPlaceholder")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] py-2.5 pl-10 pr-3.5 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                />
              </div>
              <select
                aria-label={t("member4.common.allCategories")}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-[44px] rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === "all"
                      ? t("member4.common.allCategories")
                      : t(`member4.justiceCategories.${c}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#E8CFC5] bg-[#FFF7F3] px-4 py-3 text-sm text-[#844431]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadEntries()}
              className="civic-btn civic-btn-secondary px-3 py-1.5 text-xs"
            >
              {t("member4.common.tryAgain")}
            </button>
          </div>
        )}

        <section className="mt-6 space-y-4">
          {loading ? (
            <div className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-8 text-center text-sm text-[#55705D]">
              {t("member4.justice.loading")}
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-8 text-center">
              <h2 className="text-base font-semibold text-[#173B28]">
                {t("member4.justice.emptyTitle")}
              </h2>
              <p className="mt-1 text-sm text-[#55705D]">
                {t("member4.justice.emptyHint")}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                }}
                className="civic-btn civic-btn-secondary mt-4 px-4 py-2 text-sm"
              >
                {t("member4.justice.resetFilters")}
              </button>
            </div>
          ) : (
            entries.map((entry) => (
              <article
                key={entry._id}
                className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-5 sm:p-6"
              >
                <div className="flex flex-col gap-5 sm:flex-row">
                  {entry.hasPublicPhoto && (
                    <div className="shrink-0">
                      <img
                        src={`${API_BASE_URL}/api/justice/entries/${entry._id}/photo`}
                        alt={entry.photoAlt || entry.title}
                        className="h-40 w-32 rounded-xl border-2 border-[#C8DDC2] bg-[#FAFBF7] object-cover"
                      />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#C8DDC2] bg-[#E7F1E3] px-2.5 py-0.5 text-xs font-semibold text-[#176B3A]">
                          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          {t("member4.common.verifiedBadge")}
                        </span>
                        {entry.isDemo && (
                          <span className="rounded-full border border-[#F2D9A2] bg-[#FFF6E5] px-2.5 py-0.5 text-xs font-semibold text-[#946200]">
                            {t("member4.common.demoBadge")}
                          </span>
                        )}
                        <span className="rounded-full border border-[#DCE9D8] bg-[#F2F7EF] px-2.5 py-0.5 text-xs text-[#55705D]">
                          {t(`member4.justiceCategories.${entry.category}`, {
                            defaultValue: entry.category,
                          })}
                        </span>
                      </div>
                      <time className="text-xs text-[#55705D]">
                        {new Date(entry.decisionDate).toLocaleDateString()}
                      </time>
                    </div>

                    <h2 className="mt-3 text-xl font-semibold text-[#173B28]">
                      <TranslatedText
                        text={entry.title}
                        contentType="justice"
                        contentId={entry._id}
                        field="title"
                      />
                    </h2>
                    <div className="mt-2 text-sm leading-6 text-[#55705D]">
                      <TranslatedText
                        text={entry.summary}
                        contentType="justice"
                        contentId={entry._id}
                        field="summary"
                      />
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                          {t("member4.justice.decisionLabel")}
                        </p>
                        <div className="mt-1 text-sm text-[#173B28]">
                          <TranslatedText
                            text={entry.decision}
                            contentType="justice"
                            contentId={entry._id}
                            field="decision"
                          />
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                          {t("member4.justice.sanctionLabel")}
                        </p>
                        <div className="mt-1 text-sm font-medium text-[#173B28]">
                          <TranslatedText
                            text={entry.sanction}
                            contentType="justice"
                            contentId={entry._id}
                            field="sanction"
                          />
                        </div>
                      </div>
                    </div>

                    <a
                      href={entry.officialSourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#176B3A] hover:underline focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                    >
                      {t("member4.common.officialSource")}
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </main>
  );
}
