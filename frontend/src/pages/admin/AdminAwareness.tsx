import { FormEvent, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FileText,
  Globe2,
  Plus,
} from "lucide-react";
import { API_ROOT } from "../../api/apiConfig";

type Language = "en" | "am" | "om" | "ti";

interface AwarenessPost {
  _id: string;
  language: Language;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export default function AdminAwareness() {
  const { t } = useTranslation();
  const [language, setLanguage] = useState<Language>("en");

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  const [posts, setPosts] = useState<AwarenessPost[]>([]);

  const [editingPostId, setEditingPostId] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [postsLoading, setPostsLoading] = useState(true);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);

  // Which post's ⋮ menu is open
  const [menuPostId, setMenuPostId] = useState<string | null>(null);

  const currentLabels = {
    language: t("admin.awareness.fields.language"),
    title: t("admin.awareness.fields.title"),
    content: t("admin.awareness.fields.content"),
    titlePlaceholder: t("admin.awareness.placeholders.title"),
    contentPlaceholder: t("admin.awareness.placeholders.content"),
    createButton: t("admin.awareness.createButton"),
    updateButton: t("admin.awareness.updateButton"),
    creatingButton: t("admin.awareness.creatingButton"),
    updatingButton: t("admin.awareness.updatingButton"),
    backButton: t("admin.awareness.backButton"),
    pageTitle: t("admin.awareness.pageTitle"),
    pageDescription: t("admin.awareness.pageDescription"),
    editButton: t("admin.common.edit"),
    deleteButton: t("admin.common.delete"),
    cancelButton: t("admin.common.cancel"),
    postsTitle: t("admin.awareness.postsTitle"),
    postsDescription: t("admin.awareness.postsDescription"),
    loadingPosts: t("admin.awareness.loadingPosts"),
    noPosts: t("admin.awareness.noPosts"),
    deleteConfirm: t("admin.awareness.deleteConfirm"),
  };

  const fetchPosts = async () => {
    const token = localStorage.getItem("adminToken");

    if (!token) {
      setError(t("admin.common.errors.authRequired"));
      setPostsLoading(false);
      return;
    }

    try {
      const response = await fetch(
        `${API_ROOT}/admin/awareness-posts`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || t("admin.awareness.errors.fetch"));
      }

      setPosts(data.posts);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : t("admin.awareness.errors.fetch"),
      );
    } finally {
      setPostsLoading(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, []);

  const handleLanguageChange = (selectedLanguage: Language) => {
    setLanguage(selectedLanguage);
    setTitle("");
    setContent("");
    setEditingPostId(null);
    setSuccess("");
    setError("");
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setLoading(true);
    setSuccess("");
    setError("");

    const token = localStorage.getItem("adminToken");

    if (!token) {
      setError(t("admin.common.errors.authRequired"));
      setLoading(false);
      return;
    }

    try {
      const url = editingPostId
        ? `${API_ROOT}/admin/awareness-posts/${editingPostId}`
        : `${API_ROOT}/admin/awareness-posts`;

      const response = await fetch(url, {
        method: editingPostId ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          language,
          title,
          content,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || t("admin.awareness.errors.save"));
      }

      setSuccess(
        editingPostId
          ? t("admin.awareness.success.updated")
          : t("admin.awareness.success.created"),
      );

      setTitle("");
      setContent("");
      setEditingPostId(null);

      await fetchPosts();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : t("admin.awareness.errors.save"),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (post: AwarenessPost) => {
    setEditingPostId(post._id);
    setLanguage(post.language);
    setTitle(post.title);
    setContent(post.content);
    setSuccess("");
    setError("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const handleCancelEdit = () => {
    setEditingPostId(null);
    setTitle("");
    setContent("");
    setSuccess("");
    setError("");
  };

  const handleDelete = async (postId: string) => {
    if (!window.confirm(currentLabels.deleteConfirm)) {
      return;
    }

    const token = localStorage.getItem("adminToken");

    if (!token) {
      setError(t("admin.common.errors.authRequired"));
      return;
    }

    setDeletingPostId(postId);
    setSuccess("");
    setError("");

    try {
      const response = await fetch(
        `${API_ROOT}/admin/awareness-posts/${postId}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || t("admin.awareness.errors.delete"));
      }

      if (editingPostId === postId) {
        setEditingPostId(null);
        setTitle("");
        setContent("");
      }

      setSuccess(t("admin.awareness.success.deleted"));

      await fetchPosts();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : t("admin.awareness.errors.delete"),
      );
    } finally {
      setDeletingPostId(null);
    }
  };

  const getLanguageName = (postLanguage: Language) => {
    if (postLanguage === "am") {
      return "አማርኛ";
    }

    if (postLanguage === "om") {
      return t("admin.languages.afaanOromo");
    }

    if (postLanguage === "ti") {
      return t("admin.languages.tigrigna");
    }

    return t("admin.languages.english");
  };

  const getPreview = (text: string, limit = 140) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean.length <= limit) return clean;
    return clean.slice(0, limit).trimEnd() + "…";
  };

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <section className="relative overflow-hidden border-b border-white/35 bg-white/15 pt-14 pb-14 backdrop-blur-md sm:pt-18 sm:pb-16">
        <div className="pointer-events-none absolute -right-24 top-20 h-96 w-96 rounded-full bg-[#5CE1E6]/15 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-[#7FFFD4]/15 blur-3xl" />

        <div className="relative mx-auto max-w-6xl px-5 text-center sm:px-8">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#7FFFD4]/60 bg-white/40 px-4 py-1.5 text-xs font-semibold text-[#1E262C] backdrop-blur-md">
            {t("admin.brand.administration")}
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-[#1E262C] sm:text-4xl lg:text-5xl">
            {editingPostId
              ? t("admin.awareness.editTitle")
              : currentLabels.pageTitle}
          </h1>

          <div className="mx-auto mt-6 h-1 w-20 rounded-full bg-gradient-to-r from-[#5CE1E6] to-[#7FFFD4]" />

          <p className="mx-auto mt-6 max-w-2xl text-sm leading-7 text-[#455A64] sm:text-base sm:leading-8">
            {currentLabels.pageDescription}
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-14">
        {(success || error) && (
          <div className="mb-10 space-y-3">
            {success && (
              <div className="glass-subcard flex items-start gap-3 border-[#7FFFD4]/60 p-4">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-[#1E262C] text-xs font-bold text-[#7FFFD4]">
                  ✓
                </span>
                <p className="text-sm font-medium text-[#1E262C]">{success}</p>
              </div>
            )}

            {error && (
              <div className="glass-subcard flex items-start gap-3 border-red-300/60 bg-red-50/75 p-4">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-600 text-xs font-bold text-white">
                  !
                </span>
                <p className="text-sm font-medium text-red-800">{error}</p>
              </div>
            )}
          </div>
        )}

        {/* EDITOR */}
        <section>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                {editingPostId ? t("admin.awareness.editing") : t("admin.awareness.newPublication")}
              </p>

              <h2 className="mt-2 text-2xl font-semibold text-[#1E262C] sm:text-3xl">
                {editingPostId
                  ? t("admin.awareness.updateHeading")
                  : t("admin.awareness.writeHeading")}
              </h2>
            </div>

            {editingPostId && (
              <span className="inline-flex items-center gap-2 rounded-full border border-[#7FFFD4]/60 bg-white/45 px-3.5 py-1.5 text-xs font-semibold text-[#1E262C]">
                <Plus size={13} />
                {t("admin.awareness.editingPost")}
              </span>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className="glass-card-elevated overflow-hidden"
          >
            <div className="grid gap-6 border-b border-white/35 p-6 sm:grid-cols-[180px_1fr] sm:p-7">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-[#1E262C] text-[#7FFFD4]">
                  <Globe2 size={17} />
                </div>

                <label
                  htmlFor="language"
                  className="pt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#455A64]"
                >
                  {currentLabels.language}
                </label>
              </div>

              <select
                id="language"
                value={language}
                onChange={(event) =>
                  handleLanguageChange(event.target.value as Language)
                }
                className="glass-input w-full max-w-sm rounded-full px-5 py-3 text-sm font-medium text-[#1E262C]"
              >
                <option value="en">{t("admin.languages.english")}</option>
                <option value="am">{t("admin.languages.amharic")}</option>
                <option value="om">{t("admin.languages.afaanOromo")}</option>
                <option value="ti">{t("admin.languages.tigrigna")}</option>
              </select>
            </div>

            <div className="grid gap-6 border-b border-white/35 p-6 sm:grid-cols-[180px_1fr] sm:p-7">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-[#1E262C] text-[#7FFFD4]">
                  <BookOpen size={17} />
                </div>

                <label
                  htmlFor="title"
                  className="pt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#455A64]"
                >
                  {currentLabels.title}
                </label>
              </div>

              <input
                id="title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={currentLabels.titlePlaceholder}
                required
                className="glass-input w-full px-5 py-3.5 text-base font-semibold text-[#1E262C] placeholder:text-[#60727D]"
              />
            </div>

            <div className="grid gap-6 p-6 sm:grid-cols-[180px_1fr] sm:p-7">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7FFFD4]/60 bg-[#1E262C] text-[#7FFFD4]">
                  <FileText size={17} />
                </div>

                <label
                  htmlFor="content"
                  className="pt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#455A64]"
                >
                  {currentLabels.content}
                </label>
              </div>

              <textarea
                id="content"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder={currentLabels.contentPlaceholder}
                rows={12}
                required
                className="glass-input w-full resize-y px-5 py-4 text-sm leading-7 text-[#1E262C] placeholder:text-[#60727D]"
              />
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-white/35 bg-white/20 px-6 py-5 sm:flex-row sm:justify-end sm:px-7">
              {editingPostId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="glass-pill-secondary px-6 py-3 text-sm font-semibold text-[#1E262C]"
                >
                  {currentLabels.cancelButton}
                </button>
              )}

              <button
                type="submit"
                disabled={loading}
                className="glass-pill-glow inline-flex items-center justify-center gap-2 px-7 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus size={16} />
                {loading
                  ? editingPostId
                    ? currentLabels.updatingButton
                    : currentLabels.creatingButton
                  : editingPostId
                    ? currentLabels.updateButton
                    : currentLabels.createButton}
              </button>
            </div>
          </form>
        </section>

        {/* POSTS */}
        <section className="mt-16">
          <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#455A64]">
                {t("admin.awareness.publishedContent")}
              </p>

              <h2 className="mt-2 text-2xl font-semibold text-[#1E262C] sm:text-3xl">
                {currentLabels.postsTitle}
              </h2>

              <p className="mt-2 text-sm text-[#455A64]">
                {currentLabels.postsDescription}
              </p>
            </div>

            <span className="glass-subcard inline-flex items-center gap-2 self-start rounded-full px-3.5 py-1.5 text-xs font-medium text-[#1E262C] sm:self-auto">
              <BookOpen size={13} className="text-[#5CE1E6]" />
              {t("admin.awareness.postCount", { count: posts.length })}
            </span>
          </div>

          {postsLoading ? (
            <div className="glass-card flex min-h-[300px] items-center justify-center">
              <div className="flex flex-col items-center gap-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-[#1E262C]">
                  <BookOpen
                    size={22}
                    className="animate-pulse text-[#7FFFD4]"
                  />
                </div>

                <div className="text-center">
                  <p className="text-sm font-semibold text-[#1E262C]">
                    {currentLabels.loadingPosts}
                  </p>

                  <p className="mt-1 text-xs text-[#455A64]">
                    {t("admin.awareness.loadingContent")}
                  </p>
                </div>
              </div>
            </div>
          ) : posts.length === 0 ? (
            <div className="glass-card p-10 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-[#1E262C]">
                <BookOpen size={25} className="text-[#7FFFD4]" />
              </div>

              <h3 className="text-lg font-semibold text-[#1E262C]">
                {currentLabels.noPosts}
              </h3>

              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#455A64]">
                {t("admin.awareness.emptyDescription")}
              </p>
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-2">
              {posts.map((post) => {
                const isExpanded = expandedPostId === post._id;
                const isEditing = editingPostId === post._id;
                const isMenuOpen = menuPostId === post._id;
                const isDeleting = deletingPostId === post._id;

                return (
                  <article
                    key={post._id}
                    className={`glass-card group flex flex-col overflow-hidden transition-all duration-300 ${
                      isEditing
                        ? "border-[#5CE1E6] ring-2 ring-[#5CE1E6]/40"
                        : "hover:-translate-y-1 hover:border-[#5CE1E6]"
                    }`}
                  >
                    <div className="h-1.5 bg-gradient-to-r from-[#1E262C] via-[#5CE1E6] to-[#7FFFD4]" />

                    <div className="flex flex-1 flex-col p-6 sm:p-7">
                      {/* Top row: language chip + ⋮ menu */}
                      <div className="mb-5 flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7FFFD4]/60 bg-white/45 px-3 py-1 text-xs font-semibold text-[#1E262C]">
                          <Globe2 size={12} className="text-[#5CE1E6]" />
                          {getLanguageName(post.language)}
                        </span>

                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setMenuPostId((current) =>
                                current === post._id ? null : post._id,
                              )
                            }
                            aria-label={t("admin.awareness.postActions")}
                            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/50 bg-white/35 text-lg leading-none text-[#1E262C] transition hover:border-[#5CE1E6] hover:bg-white/60"
                          >
                            ⋮
                          </button>

                          {isMenuOpen && (
                            <>
                              <button
                                type="button"
                                aria-label={t("admin.common.closeMenu")}
                                onClick={() => setMenuPostId(null)}
                                className="fixed inset-0 z-20 cursor-default"
                              />

                              <div className="glass-card-elevated absolute right-0 top-11 z-30 w-40 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuPostId(null);
                                    handleEdit(post);
                                  }}
                                  className="w-full px-4 py-3 text-left text-sm text-[#1E262C] transition hover:bg-white/40"
                                >
                                  {currentLabels.editButton}
                                </button>

                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => {
                                    setMenuPostId(null);
                                    handleDelete(post._id);
                                  }}
                                  className="w-full px-4 py-3 text-left text-sm font-medium text-red-700 transition hover:bg-red-50/75 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isDeleting
                                    ? t("admin.awareness.deleting")
                                    : currentLabels.deleteButton}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>

                      <h3 className="text-xl font-bold leading-7 text-[#1E262C] sm:text-2xl">
                        {post.title}
                      </h3>

                      <div className="mt-3 flex items-center gap-2 text-xs text-[#455A64]">
                        <CalendarDays size={13} />
                        <span>
                          {new Date(post.created_at).toLocaleDateString()}
                        </span>
                      </div>

                      <div className="my-5 h-px bg-white/35" />

                      <div className="flex-1">
                        {isExpanded ? (
                          <div className="whitespace-pre-wrap text-sm leading-7 text-[#1E262C]">
                            {post.content}
                          </div>
                        ) : (
                          <p className="text-sm leading-7 text-[#455A64]">
                            {getPreview(post.content)}
                          </p>
                        )}
                      </div>

                      {!isExpanded && (
                        <button
                          type="button"
                          onClick={() => setExpandedPostId(post._id)}
                          className="mt-4 inline-flex items-center gap-1 self-start text-xs font-semibold text-[#1E262C] underline decoration-[#5CE1E6] underline-offset-4 transition hover:text-[#455A64]"
                        >
                          {t("admin.awareness.readMore")}
                          <ChevronRight size={13} />
                        </button>
                      )}

                      {isExpanded && (
                        <button
                          type="button"
                          onClick={() => setExpandedPostId(null)}
                          className="mt-4 inline-flex items-center gap-1 self-start text-xs font-semibold text-[#1E262C] underline decoration-[#5CE1E6] underline-offset-4 transition hover:text-[#455A64]"
                        >
                          {t("admin.awareness.showLess")}
                          <ChevronDown size={13} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <footer className="mt-16 border-t border-white/35 pt-8">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#7FFFD4]/60 bg-[#1E262C] text-xs font-bold text-[#7FFFD4]">
              ✓
            </span>

            <p className="text-xs leading-6 text-[#455A64]">
              {t("admin.awareness.footer")}
            </p>
          </div>
        </footer>
      </div>
    </main>
  );
}