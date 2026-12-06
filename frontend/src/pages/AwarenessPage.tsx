import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Globe2,
  ShieldCheck,
} from "lucide-react";
import {
  getAwarenessPosts,
  type AwarenessPost,
} from "../api/awarenessApi";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { useTranslation } from "react-i18next";
import { getAuthRole } from "../services/auth";

export default function AwarenessPage() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<AwarenessPost[]>([]);
  const { language, setLanguage } = useLanguage();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  // New: which article is open (null = list view)
  const [selectedPost, setSelectedPost] =
    useState<AwarenessPost | null>(null);
function LogoMark({ className = "h-10 w-10" }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <img
      src="/safelink-logo.png"
      alt={t("common.logoAlt")}
      className={`${className} object-contain`}
      draggable={false}
    />
  );
}
  useEffect(() => {
    const loadPosts = async () => {
      try {
        setLoading(true);
        setHasError(false);

        const data = await getAwarenessPosts();
        setPosts(data);
      } catch (err) {
        console.error("Failed to load awareness posts:", err);
        setHasError(true);
      } finally {
        setLoading(false);
      }
    };

    loadPosts();
  }, []);

  const filteredPosts = posts.filter(
    (post) => post.language === language,
  );

  /* -----------------------------------------------------------
     Preview helper: show the first ~150 characters so the card
     reads like a Medium/Substack teaser, not the whole article.
  ----------------------------------------------------------- */
  const getPreview = (content: string, limit = 150) => {
    const clean = content.replace(/\s+/g, " ").trim();
    if (clean.length <= limit) return clean;
    return clean.slice(0, limit).trimEnd() + "…";
  };

  /* -----------------------------------------------------------
     ARTICLE VIEW — opens when selectedPost is set
  ----------------------------------------------------------- */
  if (selectedPost) {
    return (
      <main className="min-h-screen bg-transparent text-[#1E262C]">
        {/* NAVBAR */}
        <header className="fixed left-0 right-0 top-0 z-50">
          <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
            <nav className="glass-nav flex items-center justify-between px-4 py-2.5 sm:px-6">
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="group flex items-center gap-3"
                aria-label={t("awareness.backToResources")}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-[#1E262C] text-white transition group-hover:shadow-[0_0_14px_rgba(92,225,230,0.4)]">
                  <ArrowLeft size={18} />
                </div>

                <div className="text-left">
                  <p className="text-sm font-bold text-[#1E262C]">
                    {t("awareness.backToResources")}
                  </p>

                  <p className="mt-0.5 text-[9px] font-semibold tracking-[0.25em] text-[#495863]">
                    {t("common.awareness")}
                  </p>
                </div>
              </button>

              <span className="hidden rounded-full border border-white/50 bg-white/40 px-3.5 py-1.5 text-xs font-semibold text-[#1E262C] sm:inline-flex">
                {t(`language.${language}`)}
              </span>
            </nav>
          </div>
        </header>

        {/* ARTICLE */}
        <article className="mx-auto max-w-3xl px-5 pt-32 pb-20 sm:px-8 sm:pt-36">
          <div className="glass-card p-7 sm:p-10">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex rounded-full border border-[#5CE1E6]/50 bg-white/45 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#1E262C]">
                {t("awareness.resource")}
              </span>

              <span className="inline-flex items-center gap-1.5 text-xs text-[#495863]">
                <CalendarDays size={13} />
                {new Date(
                  selectedPost.created_at,
                ).toLocaleDateString(
                  language === "am"
                    ? "am-ET"
                    : language === "om"
                      ? "om-ET"
                      : language === "ti"
                        ? "ti-ET"
                        : "en",
                )}
              </span>
            </div>

            <h1 className="mt-6 text-3xl font-bold leading-[1.12] tracking-tight text-[#1E262C] sm:text-5xl">
              {selectedPost.title}
            </h1>

            <div className="mt-7 h-1 w-20 rounded-full bg-gradient-to-r from-[#7FFFD4] to-[#5CE1E6]" />

            <div className="mt-9 whitespace-pre-line text-base leading-8 text-[#2D3942] sm:text-lg sm:leading-9">
              {selectedPost.content}
            </div>

            <div className="mt-12 border-t border-white/35 pt-8">
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="glass-pill-glow group gap-3 px-6 py-3.5 text-sm"
              >
                <ArrowLeft
                  size={16}
                  className="text-[#7FFFD4] transition-transform duration-200 group-hover:-translate-x-1"
                />
                {t("awareness.backToAllResources")}
              </button>
            </div>
          </div>
        </article>
      </main>
    );
  }

  /* -----------------------------------------------------------
     LIST VIEW — default
  ----------------------------------------------------------- */
  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      {/* NAVBAR */}
      <header className="fixed left-0 right-0 top-0 z-50">
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          <nav className="glass-nav flex items-center justify-between px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const idx =
                    typeof window !== "undefined" &&
                    window.history.state &&
                    typeof window.history.state.idx === "number"
                      ? window.history.state.idx
                      : 0;
                  if (idx > 0) {
                    navigate(-1);
                  } else {
                    const role = getAuthRole();
                    navigate(
                      role === "survivor"
                        ? "/user/dashboard"
                        : role === "advisor"
                          ? "/advisor/dashboard"
                          : "/support",
                    );
                  }
                }}
                aria-label={t("back")}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/50 bg-white/40 text-[#1E262C] transition hover:bg-white/65"
              >
                <ArrowLeft size={18} />
              </button>

              <LogoMark className="h-9 w-9" />

              <div className="text-left">
                <p className="text-lg font-extrabold leading-none tracking-tight text-[#1E262C]">
                  SafeLink
                </p>

                <p className="mt-0.5 text-[9px] font-semibold tracking-[0.22em] text-[#495863]">
                  ETHIOPIA
                </p>
              </div>
            </div>

            <span className="hidden rounded-full border border-white/50 bg-white/40 px-4 py-1.5 text-xs font-semibold text-[#1E262C] sm:inline-flex">
              {t("awareness.title")}
            </span>
          </nav>
        </div>
      </header>

      {/* HERO */}
      <section className="relative overflow-hidden bg-transparent pt-32 pb-12 sm:pt-36 sm:pb-16">
        <div className="relative mx-auto max-w-6xl px-5 text-center sm:px-8">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/50 bg-white/35 px-4 py-1.5 text-xs font-semibold text-[#1E262C] backdrop-blur-md">
            {t("awareness.title")}
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-[#1E262C] sm:text-4xl lg:text-5xl">
            {t("awareness.title")}
          </h1>

          <div className="mx-auto mt-6 h-1 w-20 rounded-full bg-gradient-to-r from-[#7FFFD4] to-[#5CE1E6]" />

          <p className="mx-auto mt-6 max-w-2xl text-sm leading-7 text-[#3D4B56] sm:text-base sm:leading-8">
            {t("awareness.heroDescription")}
          </p>
        </div>
      </section>

      {/* MAIN CONTENT */}
      <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-12">
        {/* Language Section */}
        <section className="glass-card mb-10 p-5 sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-white/45">
                <Globe2 size={19} className="text-[#1E262C]" />
              </div>

              <div>
                <h2 className="text-sm font-semibold text-[#1E262C]">
                  {t("awareness.chooseLanguage")}
                </h2>

                <p className="mt-0.5 text-xs text-[#495863]">
                  {t("awareness.languageDescription")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(["en", "am", "om", "ti"] as const).map((langOpt) => (
                <button
                  key={langOpt}
                  type="button"
                  onClick={() => setLanguage(langOpt)}
                  className={`rounded-full px-4 py-2.5 text-sm font-semibold transition-all duration-200 ${
                    language === langOpt
                      ? "bg-[#1E262C] text-white shadow-[0_0_14px_rgba(92,225,230,0.4)] ring-1 ring-[#7FFFD4]"
                      : "border border-white/50 bg-white/35 text-[#1E262C] hover:bg-white/55"
                  }`}
                >
                  {t(`language.${langOpt}`)}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Section Heading */}
        {!loading && !hasError && filteredPosts.length > 0 && (
          <div className="mb-8 flex items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#3D4B56]">
                {t("awareness.knowledge")}
              </p>

              <h2 className="text-2xl font-semibold text-[#1E262C] sm:text-3xl">
                {t("awareness.latest")}
              </h2>
            </div>

            <div className="hidden items-center gap-2 rounded-full border border-white/50 bg-white/35 px-4 py-1.5 text-xs font-medium text-[#1E262C] backdrop-blur-md sm:flex">
              <BookOpen size={13} />
              {t("awareness.resource", { count: filteredPosts.length })}
            </div>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="glass-card flex min-h-[300px] items-center justify-center">
            <div className="flex flex-col items-center gap-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-white/45">
                <BookOpen size={22} className="animate-pulse text-[#1E262C]" />
              </div>

              <div className="text-center">
                <p className="text-sm font-semibold text-[#1E262C]">
                  {t("awareness.loading")}
                </p>

                <p className="mt-1 text-xs text-[#495863]">
                  {t("awareness.loadingDescription")}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Error */}
        {!loading && hasError && (
          <div className="glass-card p-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#1E262C]">
              <ShieldCheck size={22} className="text-[#7FFFD4]" />
            </div>

            <h3 className="font-semibold text-[#1E262C]">
              {t("awareness.loadError")}
            </h3>

            <p className="mt-2 text-sm text-[#3D4B56]">
              {t("awareness.loadFailureMessage")}
            </p>
          </div>
        )}

        {/* No Posts */}
        {!loading && !hasError && filteredPosts.length === 0 && (
          <div className="glass-card p-10 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/50 bg-white/45">
              <BookOpen size={25} className="text-[#1E262C]" />
            </div>

            <h3 className="text-lg font-semibold text-[#1E262C]">
              {t("awareness.none")}
            </h3>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#3D4B56]">
              {t("awareness.noneDescription")}
            </p>
          </div>
        )}

        {/* POSTS */}
        {!loading && !hasError && filteredPosts.length > 0 && (
          <div className="grid gap-6 lg:grid-cols-2">
            {filteredPosts.map((post, index) => (
              <article
                key={post._id}
                onClick={() => setSelectedPost(post)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" ||
                    event.key === " "
                  ) {
                    event.preventDefault();
                    setSelectedPost(post);
                  }
                }}
                role="button"
                tabIndex={0}
                className="glass-card group flex h-full cursor-pointer flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-[#5CE1E6]/80 hover:bg-white/35"
              >
                <div className="h-1 bg-gradient-to-r from-[#7FFFD4] to-[#5CE1E6]" />

                <div className="flex flex-1 flex-col p-6 sm:p-7">
                  <div className="mb-5 flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/50 bg-white/40 transition group-hover:bg-[#1E262C]">
                      <BookOpen
                        size={18}
                        className="text-[#1E262C] transition group-hover:text-[#7FFFD4]"
                      />
                    </div>

                    <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-[#1E262C] px-2.5 text-xs font-bold text-[#7FFFD4]">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                  </div>

                  <h2 className="text-xl font-bold leading-7 text-[#1E262C]">
                    {post.title}
                  </h2>

                  <div className="mt-3 flex items-center gap-2 text-xs text-[#495863]">
                    <CalendarDays size={14} />
                    <span>
                      {new Date(post.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="my-5 h-px bg-white/35" />

                  <p className="flex-1 text-sm leading-7 text-[#2D3942]">
                    {getPreview(post.content)}
                  </p>

                  <div className="mt-6 flex items-center justify-between border-t border-white/35 pt-4">
                    <span className="text-xs font-medium text-[#495863]">
                      SafeLink resource
                    </span>

                    <span className="flex items-center gap-1 text-xs font-semibold text-[#1E262C]">
                      Read more
                      <ChevronRight
                        size={14}
                        className="transition-transform group-hover:translate-x-1"
                      />
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* BOTTOM TRUST SECTION */}
        {!loading && !hasError && filteredPosts.length > 0 && (
          <div className="glass-card-elevated mt-12 px-6 py-8 sm:px-10">
            <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-white/45">
                <LogoMark className="h-10 w-10" />
              </div>

              <div>
                <h3 className="font-semibold text-[#1E262C]">
                  Stay informed. Stay safe.
                </h3>

                <p className="mt-1 text-sm leading-6 text-[#3D4B56]">
                  Explore the available resources and use trusted
                  information to support safer decisions.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}