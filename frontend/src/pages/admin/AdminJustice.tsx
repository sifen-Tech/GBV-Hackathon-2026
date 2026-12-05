import { useCallback, useEffect, useState, FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  EyeOff,
  Globe,
  ImagePlus,
  Plus,
  Scale,
  Trash2,
} from "lucide-react";
import { adminFetch } from "../../features/admin/api";
import { API_BASE_URL } from "../../features/civic/constants";
import DictationButton from "../../features/civic/DictationButton";
import "../../features/civic/civic.css";

interface AdminJusticeEntry {
  _id: string;
  title: string;
  summary: string;
  decision: string;
  sanction: string;
  category: string;
  decisionDate: string;
  officialSourceUrl: string;
  photo?: {
    filename: string;
    originalName: string;
  };
  photoAlt?: string;
  photoPermissionConfirmed?: boolean;
  verified: boolean;
  published: boolean;
  isDemo: boolean;
}

function AdminPhotoPreview({
  entryId,
  alt,
  cacheKey,
}: {
  entryId: string;
  alt: string;
  cacheKey?: string;
}) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    const token = localStorage.getItem("adminToken");
    fetch(`${API_BASE_URL}/api/admin/justice/${entryId}/photo`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [entryId, cacheKey]);

  if (!src) {
    return (
      <div className="flex h-36 w-28 items-center justify-center rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] text-xs text-[#55705D]">
        ...
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className="h-36 w-28 rounded-xl border-2 border-[#C8DDC2] bg-[#FAFBF7] object-cover"
    />
  );
}

export default function AdminJustice() {
  const { t, i18n } = useTranslation();
  const [entries, setEntries] = useState<AdminJusticeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [decision, setDecision] = useState("");
  const [sanction, setSanction] = useState("");
  const [category, setCategory] = useState("procurement");
  const [decisionDate, setDecisionDate] = useState("");
  const [officialSourceUrl, setOfficialSourceUrl] = useState("");

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [photoAlt, setPhotoAlt] = useState("");
  const [photoPermission, setPhotoPermission] = useState(false);

  const [confirmUnpublishId, setConfirmUnpublishId] = useState<string | null>(
    null,
  );

  const loadEntries = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminFetch<{ entries: AdminJusticeEntry[] }>(
        "/api/admin/justice",
      );
      setEntries(data.entries || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  function handleSelectDraftPhoto(file: File | null) {
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(file ? URL.createObjectURL(file) : "");
    if (!file) {
      setPhotoPermission(false);
      setPhotoAlt("");
    }
  }

  async function createEntry(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (photoFile && !photoPermission) {
      setError(t("member4.adminJustice.photoPermissionError"));
      return;
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.append("title", title);
      formData.append("summary", summary);
      formData.append("decision", decision);
      formData.append("sanction", sanction);
      formData.append("category", category);
      formData.append("decisionDate", decisionDate);
      formData.append("officialSourceUrl", officialSourceUrl);
      formData.append("isDemo", "true");
      formData.append("originalLanguage", i18n.language || "en");
      formData.append("photoPermissionConfirmed", String(photoPermission));
      if (photoAlt.trim()) {
        formData.append("photoAlt", photoAlt.trim());
      }
      if (photoFile) {
        formData.append("photo", photoFile);
      }

      await adminFetch("/api/admin/justice", {
        method: "POST",
        body: formData,
      });

      setTitle("");
      setSummary("");
      setDecision("");
      setSanction("");
      setDecisionDate("");
      setOfficialSourceUrl("");
      handleSelectDraftPhoto(null);
      await loadEntries();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    } finally {
      setSaving(false);
    }
  }

  async function runAction(id: string, action: "verify" | "publish" | "unpublish") {
    setError("");
    try {
      await adminFetch(`/api/admin/justice/${id}/${action}`, {
        method: "PATCH",
      });
      setConfirmUnpublishId(null);
      await loadEntries();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    }
  }

  async function removeExistingPhoto(id: string) {
    setError("");
    try {
      await adminFetch(`/api/admin/justice/${id}/photo`, {
        method: "PATCH",
        body: JSON.stringify({ remove: true }),
      });
      await loadEntries();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    }
  }

  async function replaceExistingPhoto(id: string, file: File) {
    setError("");
    try {
      const formData = new FormData();
      formData.append("photo", file);
      formData.append("photoPermissionConfirmed", "true");
      await adminFetch(`/api/admin/justice/${id}/photo`, {
        method: "PATCH",
        body: formData,
      });
      await loadEntries();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    }
  }

  return (
    <main className="civic-scope min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-10">
        <header className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] text-[#176B3A]">
              <Scale className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[#173B28]">
                {t("member4.adminJustice.title")}
              </h1>
              <p className="mt-1 text-sm text-[#55705D]">
                {t("member4.adminJustice.subtitle")}
              </p>
            </div>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border-2 border-[#E8CFC5] bg-[#FFF7F3] px-4 py-3 text-sm text-[#844431]"
          >
            {error}
          </div>
        )}

        <section className="mt-6 rounded-2xl border-2 border-[#DCE9D8] bg-white p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-[#173B28]">
            <Plus className="h-5 w-5 text-[#176B3A]" aria-hidden="true" />
            {t("member4.adminJustice.createHeading")}
          </h2>
          <form
            onSubmit={createEntry}
            className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <input
              type="text"
              required
              placeholder={t("member4.adminJustice.titlePlaceholder")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-[44px] rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            />
            <input
              type="url"
              required
              placeholder={t("member4.adminJustice.urlPlaceholder")}
              value={officialSourceUrl}
              onChange={(e) => setOfficialSourceUrl(e.target.value)}
              className="min-h-[44px] rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            />
            <select
              aria-label={t("member4.common.allCategories")}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[44px] rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            >
              <option value="procurement">
                {t("member4.justiceCategories.procurement")}
              </option>
              <option value="public_funds">
                {t("member4.justiceCategories.public_funds")}
              </option>
              <option value="administrative">
                {t("member4.justiceCategories.administrative")}
              </option>
              <option value="judicial">
                {t("member4.justiceCategories.judicial")}
              </option>
            </select>
            <input
              type="date"
              required
              value={decisionDate}
              onChange={(e) => setDecisionDate(e.target.value)}
              className="min-h-[44px] rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            />

            <div className="space-y-2 sm:col-span-2">
              <textarea
                required
                rows={3}
                placeholder={t("member4.adminJustice.summaryPlaceholder")}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className="w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
              />
              <DictationButton
                value={summary}
                onChange={setSummary}
                disabled={saving}
              />
            </div>

            <input
              type="text"
              required
              placeholder={t("member4.adminJustice.decisionPlaceholder")}
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              className="min-h-[44px] rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            />
            <input
              type="text"
              required
              placeholder={t("member4.adminJustice.sanctionPlaceholder")}
              value={sanction}
              onChange={(e) => setSanction(e.target.value)}
              className="min-h-[44px] rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            />

            <div className="space-y-3 rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] p-4 sm:col-span-2">
              <p className="text-sm font-medium text-[#173B28]">
                {t("member4.adminJustice.photoLabel")}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <label className="civic-btn civic-btn-secondary cursor-pointer px-3.5 py-2 text-xs">
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {photoFile
                      ? t("member4.adminJustice.photoReplace")
                      : t("member4.adminJustice.photoChoose")}
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    onChange={(e) =>
                      handleSelectDraftPhoto(e.target.files?.[0] || null)
                    }
                    className="hidden"
                  />
                </label>
                {photoFile && (
                  <button
                    type="button"
                    onClick={() => handleSelectDraftPhoto(null)}
                    className="civic-btn civic-btn-danger px-3.5 py-2 text-xs"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {t("member4.adminJustice.photoRemove")}
                  </button>
                )}
              </div>

              {photoPreviewUrl && (
                <div className="space-y-3 pt-2">
                  <img
                    src={photoPreviewUrl}
                    alt={photoAlt || t("member4.adminJustice.photoAltPlaceholder")}
                    className="max-h-48 rounded-xl border border-[#DCE9D8] object-cover"
                  />
                  <input
                    type="text"
                    maxLength={250}
                    placeholder={t("member4.adminJustice.photoAltPlaceholder")}
                    value={photoAlt}
                    onChange={(e) => setPhotoAlt(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border-2 border-[#DCE9D8] bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                  />
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[#173B28]">
                    <input
                      type="checkbox"
                      checked={photoPermission}
                      onChange={(e) => setPhotoPermission(e.target.checked)}
                      className="h-5 w-5 rounded border-[#C8DDC2] text-[#2F8F4E] focus:ring-[#2F8F4E]"
                    />
                    <span>{t("member4.adminJustice.photoPermissionLabel")}</span>
                  </label>
                </div>
              )}
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="civic-btn civic-btn-primary px-5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E] focus:ring-offset-2"
              >
                {saving
                  ? t("member4.adminJustice.creatingBtn")
                  : t("member4.adminJustice.createBtn")}
              </button>
            </div>
          </form>
        </section>

        <section className="mt-6 space-y-4">
          {loading ? (
            <div className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-8 text-center text-sm text-[#55705D]">
              {t("member4.adminJustice.loading")}
            </div>
          ) : entries.length === 0 ? (
            <div className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-8 text-center">
              <h2 className="text-base font-semibold text-[#173B28]">
                {t("member4.adminJustice.emptyTitle")}
              </h2>
              <p className="mt-1 text-sm text-[#55705D]">
                {t("member4.adminJustice.emptyHint")}
              </p>
            </div>
          ) : (
            entries.map((entry) => (
              <article
                key={entry._id}
                className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-5 sm:p-6"
              >
                <div className="flex flex-col gap-5 sm:flex-row">
                  {entry.photo?.filename && (
                    <div className="flex shrink-0 flex-col items-start gap-2">
                      <AdminPhotoPreview
                        entryId={entry._id}
                        alt={entry.photoAlt || entry.title}
                        cacheKey={entry.photo.filename}
                      />
                      <div className="flex gap-2">
                        <label
                          title={t("member4.adminJustice.photoReplace")}
                          aria-label={t("member4.adminJustice.photoReplace")}
                          className="civic-btn civic-btn-secondary min-w-[44px] cursor-pointer px-3 py-1.5 text-xs"
                        >
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void replaceExistingPhoto(entry._id, f);
                            }}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          title={t("member4.adminJustice.photoRemove")}
                          aria-label={t("member4.adminJustice.photoRemove")}
                          onClick={() => void removeExistingPhoto(entry._id)}
                          className="civic-btn civic-btn-danger min-w-[44px] px-3 py-1.5 text-xs"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            entry.verified
                              ? "border-[#C8DDC2] bg-[#E7F1E3] text-[#176B3A]"
                              : "border-[#F2D9A2] bg-[#FFF6E5] text-[#946200]"
                          }`}
                        >
                          {entry.verified
                            ? t("member4.adminJustice.verifiedBadge")
                            : t("member4.adminJustice.unverifiedBadge")}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            entry.published
                              ? "border-[#176B3A] bg-[#176B3A] text-white"
                              : "border-[#D5DDD5] bg-[#EEF1EE] text-[#4C5E50]"
                          }`}
                        >
                          {entry.published
                            ? t("member4.adminJustice.publishedBadge")
                            : t("member4.adminJustice.draftBadge")}
                        </span>
                        {entry.isDemo && (
                          <span className="rounded-full border border-[#F2D9A2] bg-[#FFF6E5] px-2.5 py-0.5 text-xs font-semibold text-[#946200]">
                            {t("member4.common.demoBadge")}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-[#55705D]">
                        {new Date(entry.decisionDate).toLocaleDateString()}
                      </span>
                    </div>

                    <h3 className="mt-3 text-xl font-semibold text-[#173B28]">
                      {entry.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-[#55705D]">
                      {entry.summary}
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4 sm:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                          {t("member4.justice.decisionLabel")}
                        </p>
                        <p className="mt-1 text-sm text-[#173B28]">
                          {entry.decision}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                          {t("member4.justice.sanctionLabel")}
                        </p>
                        <p className="mt-1 text-sm font-medium text-[#173B28]">
                          {entry.sanction}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EEF4EB] pt-3">
                      {!entry.verified && (
                        <button
                          type="button"
                          onClick={() => void runAction(entry._id, "verify")}
                          className="civic-btn civic-btn-secondary px-3.5 py-2 text-xs"
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          {t("member4.adminJustice.verifyBtn")}
                        </button>
                      )}
                      {!entry.published ? (
                        <button
                          type="button"
                          disabled={!entry.verified}
                          onClick={() => void runAction(entry._id, "publish")}
                          className="civic-btn civic-btn-primary px-3.5 py-2 text-xs"
                        >
                          <Globe className="h-4 w-4" aria-hidden="true" />
                          {t("member4.adminJustice.publishBtn")}
                        </button>
                      ) : confirmUnpublishId === entry._id ? (
                        <div
                          role="dialog"
                          aria-modal="false"
                          className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-[#9A4733] bg-[#FFF7F3] px-3 py-2"
                        >
                          <span className="text-xs font-semibold text-[#844431]">
                            {t("member4.adminJustice.confirmUnpublishTitle")}
                          </span>
                          <button
                            type="button"
                            onClick={() => void runAction(entry._id, "unpublish")}
                            className="civic-btn civic-btn-danger px-3 py-1.5 text-xs"
                          >
                            {t("member4.adminJustice.confirmUnpublishBtn")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmUnpublishId(null)}
                            className="civic-btn civic-btn-secondary px-3 py-1.5 text-xs"
                          >
                            {t("member4.common.cancel")}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmUnpublishId(entry._id)}
                          className="civic-btn civic-btn-secondary px-3.5 py-2 text-xs"
                        >
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                          {t("member4.adminJustice.unpublishBtn")}
                        </button>
                      )}
                    </div>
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
