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
    <main className="civic-scope min-h-screen bg-transparent px-4 py-8 text-[#1E262C] sm:px-6 lg:px-10">
      <div className="mx-auto max-w-5xl">
        <nav
          aria-label="Justice navigation"
          className="mb-6 flex flex-wrap items-center justify-between gap-2"
        >
          <Link
            to={getAuthRole() === "survivor" ? "/user/dashboard" : "/"}
            className="glass-pill-secondary min-h-[44px] px-4 py-2 text-xs"
          >
            &larr; SafeLink
          </Link>
          <Link
            to="/report-injustice"
            className="glass-pill-secondary min-h-[44px] px-4 py-2 text-xs"
          >
            {t("member4.justice.reportLink")}
          </Link>
        </nav>

        <header className="glass-card overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#7FFFD4] to-[#5CE1E6]" />
          <div className="p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-white/45 text-[#1E262C]">
                <Scale className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold text-[#1E262C] sm:text-3xl">
                  {t("member4.justice.title")}
                </h1>
                <p className="mt-1 text-sm leading-6 text-[#3D4B56]">
                  {t("member4.justice.subtitle")}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#495863]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label={t("member4.justice.searchPlaceholder")}
                  placeholder={t("member4.justice.searchPlaceholder")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="glass-input min-h-[44px] w-full py-2.5 pl-10 pr-3.5 text-sm"
                />
              </div>
              <select
                aria-label={t("member4.common.allCategories")}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="glass-input min-h-[44px] px-3.5 py-2.5 text-sm"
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
            className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-300/70 bg-red-50/80 px-4 py-3 text-sm text-red-900"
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
            <div className="glass-card p-8 text-center text-sm text-[#3D4B56]">
              {t("member4.justice.loading")}
            </div>
          ) : entries.length === 0 ? (
            <div className="glass-card p-8 text-center">
              <h2 className="text-base font-semibold text-[#1E262C]">
                {t("member4.justice.emptyTitle")}
              </h2>
              <p className="mt-1 text-sm text-[#3D4B56]">
                {t("member4.justice.emptyHint")}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategory("all");
                }}
                className="civic-btn civic-btn-secondary mt-4 px-5 py-2 text-sm"
              >
                {t("member4.justice.resetFilters")}
              </button>
            </div>
          ) : (
            entries.map((entry) => (
              <article
                key={entry._id}
                className="glass-card p-6 sm:p-7"
              >
                <div className="flex flex-col gap-5 sm:flex-row">
                  {entry.hasPublicPhoto && (
                    <div className="shrink-0">
                      <img
                        src={`${API_BASE_URL}/api/justice/entries/${entry._id}/photo`}
                        alt={entry.photoAlt || entry.title}
                        className="h-40 w-32 rounded-2xl border border-white/50 bg-white/40 object-cover"
                      />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#7FFFD4]/60 bg-white/45 px-2.5 py-0.5 text-xs font-semibold text-[#1E262C]">
                          <ShieldCheck className="h-3.5 w-3.5 text-[#5CE1E6]" aria-hidden="true" />
                          {t("member4.common.verifiedBadge")}
                        </span>
                        {entry.isDemo && (
                          <span className="rounded-full border border-amber-300/70 bg-amber-50/80 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                            {t("member4.common.demoBadge")}
                          </span>
                        )}
                        <span className="rounded-full border border-white/45 bg-white/35 px-2.5 py-0.5 text-xs text-[#3D4B56]">
                          {t(`member4.justiceCategories.${entry.category}`, {
                            defaultValue: entry.category,
                          })}
                        </span>
                      </div>
                      <time className="text-xs text-[#495863]">
                        {new Date(entry.decisionDate).toLocaleDateString()}
                      </time>
                    </div>

                    <h2 className="mt-3 text-xl font-semibold text-[#1E262C]">
                      <TranslatedText
                        text={entry.title}
                        contentType="justice"
                        contentId={entry._id}
                        field="title"
                      />
                    </h2>
                    <div className="mt-2 text-sm leading-6 text-[#3D4B56]">
                      <TranslatedText
                        text={entry.summary}
                        contentType="justice"
                        contentId={entry._id}
                        field="summary"
                      />
                    </div>

                    <div className="glass-subcard mt-4 grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#495863]">
                          {t("member4.justice.decisionLabel")}
                        </p>
                        <div className="mt-1 text-sm text-[#1E262C]">
                          <TranslatedText
                            text={entry.decision}
                            contentType="justice"
                            contentId={entry._id}
                            field="decision"
                          />
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#495863]">
                          {t("member4.justice.sanctionLabel")}
                        </p>
                        <div className="mt-1 text-sm font-medium text-[#1E262C]">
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
                      className="mt-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#1E262C] hover:underline"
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
