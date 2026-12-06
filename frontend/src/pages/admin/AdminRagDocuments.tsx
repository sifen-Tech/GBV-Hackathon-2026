import { FormEvent, useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Layers,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deleteRagDocument,
  downloadRagDocumentFile,
  fetchRagDocumentDetails,
  fetchRagDocuments,
  reprocessRagDocument,
  toggleRagDocumentActive,
  toggleRagDocumentApproved,
  updateRagDocument,
  uploadRagDocument,
  type RagCategory,
  type RagChunkPreview,
  type RagDocumentItem,
  type RagDocumentsSummary,
} from "../../api/ragApi";
import type { Language } from "../../types/session";

export default function AdminRagDocuments() {
  const { t } = useTranslation();

  const [documents, setDocuments] = useState<RagDocumentItem[]>([]);
  const [summary, setSummary] = useState<RagDocumentsSummary>({
    total: 0,
    ready: 0,
    failed: 0,
    processing: 0,
    retrievable: 0,
    totalChunks: 0,
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Filters
  const [filterStatus, setFilterStatus] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterLanguage, setFilterLanguage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Form state (create / edit)
  const [editingDoc, setEditingDoc] = useState<RagDocumentItem | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<RagCategory | "auto">("auto");
  const [language, setLanguage] = useState<Language | "auto">("auto");
  const [approved, setApproved] = useState(true);
  const [active, setActive] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Chunk preview modal
  const [previewDoc, setPreviewDoc] = useState<RagDocumentItem | null>(null);
  const [previewChunks, setPreviewChunks] = useState<RagChunkPreview[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const loadDocuments = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await fetchRagDocuments({
        status: filterStatus || undefined,
        category: filterCategory || undefined,
        language: filterLanguage || undefined,
        search: searchQuery || undefined,
      });
      setDocuments(data.documents);
      setSummary(data.summary);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load RAG documents.",
      );
    } finally {
      setLoading(false);
    }
  }, [filterStatus, filterCategory, filterLanguage, searchQuery]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const resetForm = () => {
    setEditingDoc(null);
    setTitle("");
    setDescription("");
    setCategory("auto");
    setLanguage("auto");
    setApproved(true);
    setActive(true);
    setSelectedFile(null);
  };

  const handleStartEdit = (doc: RagDocumentItem) => {
    setEditingDoc(doc);
    setTitle(doc.title);
    setDescription(doc.description || "");
    setCategory(doc.category);
    setLanguage(doc.language);
    setApproved(doc.approved);
    setActive(doc.active);
    setSelectedFile(null);
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!title.trim()) {
      setError("Document title is required.");
      return;
    }

    if (!editingDoc && !selectedFile) {
      setError("Please select a PDF, DOCX, or TXT file to upload.");
      return;
    }

    const formData = new FormData();
    formData.append("title", title.trim());
    formData.append("description", description.trim());
    formData.append("category", category);
    formData.append("language", language);
    formData.append("approved", String(approved));
    formData.append("active", String(active));
    if (selectedFile) {
      formData.append("file", selectedFile);
    }

    try {
      setSubmitting(true);
      const res = editingDoc
        ? await updateRagDocument(editingDoc._id, formData)
        : await uploadRagDocument(formData);

      if (res.success) {
        setSuccess(res.message);
        resetForm();
      } else {
        setError(res.message || "Document processing failed.");
      }
      await loadDocuments();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save RAG document.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (doc: RagDocumentItem) => {
    try {
      setError("");
      await toggleRagDocumentActive(doc._id, !doc.active);
      setSuccess(
        `"${doc.title}" ${!doc.active ? "activated" : "deactivated"}.`,
      );
      await loadDocuments();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update active status.",
      );
    }
  };

  const handleToggleApproved = async (doc: RagDocumentItem) => {
    try {
      setError("");
      await toggleRagDocumentApproved(doc._id, !doc.approved);
      setSuccess(
        `"${doc.title}" ${!doc.approved ? "approved" : "unapproved"}.`,
      );
      await loadDocuments();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update approval.",
      );
    }
  };

  const handleReprocess = async (doc: RagDocumentItem) => {
    try {
      setError("");
      setSuccess("");
      const res = await reprocessRagDocument(doc._id);
      if (res.success) {
        setSuccess(res.message);
      } else {
        setError(res.message);
      }
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reprocessing failed.");
    }
  };

  const handleDelete = async (doc: RagDocumentItem) => {
    if (!window.confirm(t("admin.rag.confirmDelete"))) return;
    try {
      setError("");
      await deleteRagDocument(doc._id);
      if (editingDoc?._id === doc._id) resetForm();
      setSuccess(`Deleted "${doc.title}" and all indexed chunks.`);
      await loadDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleOpenPreview = async (doc: RagDocumentItem) => {
    setPreviewDoc(doc);
    setPreviewChunks([]);
    setLoadingPreview(true);
    try {
      const data = await fetchRagDocumentDetails(doc._id);
      setPreviewChunks(data.chunks || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chunks.");
    } finally {
      setLoadingPreview(false);
    }
  };

  const inputClass =
    "glass-input w-full px-4 py-2.5 text-sm text-[#1E262C]";

  return (
    <main className="min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        {/* Header */}
        <header className="glass-card-elevated p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#455A64]">
                {t("admin.rag.eyebrow")}
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#1E262C] sm:text-3xl">
                {t("admin.rag.title")}
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#455A64]">
                {t("admin.rag.description")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDocuments()}
              className="glass-pill-secondary inline-flex items-center gap-2 self-start px-4 py-2.5 text-xs font-semibold text-[#1E262C]"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              {t("admin.dashboard.refresh")}
            </button>
          </div>

          {/* Stats */}
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="glass-subcard p-4">
              <p className="text-xs font-medium text-[#455A64]">
                {t("admin.rag.stats.total")}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#1E262C]">
                {summary.total}
              </p>
            </div>
            <div className="glass-subcard border-[#7FFFD4]/60 p-4">
              <p className="text-xs font-medium text-[#1E262C]">
                {t("admin.rag.stats.retrievable")}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#1E262C]">
                {summary.retrievable}
              </p>
            </div>
            <div className="glass-subcard p-4">
              <p className="text-xs font-medium text-[#455A64]">
                {t("admin.rag.stats.chunks")}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#1E262C]">
                {summary.totalChunks}
              </p>
            </div>
            <div className="glass-subcard p-4">
              <p className="text-xs font-medium text-[#455A64]">
                {t("admin.rag.stats.failed")}
              </p>
              <p className="mt-1 text-2xl font-bold text-red-700">
                {summary.failed}
              </p>
            </div>
          </div>

          <p className="mt-4 flex items-center gap-2 text-xs text-[#455A64]">
            <ShieldCheck size={15} className="shrink-0 text-[#5CE1E6]" />
            <span>{t("admin.rag.onlyApprovedNote")}</span>
          </p>
        </header>

        {/* Alerts */}
        {error && (
          <div
            role="alert"
            className="glass-subcard mt-5 flex items-start justify-between gap-3 border-red-300/60 bg-red-50/75 px-4 py-3 text-sm text-red-800"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => setError("")}>
              <X size={16} />
            </button>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="glass-subcard mt-5 flex items-start justify-between gap-3 border-[#7FFFD4]/60 px-4 py-3 text-sm text-[#1E262C]"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                size={18}
                className="mt-0.5 shrink-0 text-[#5CE1E6]"
              />
              <span>{success}</span>
            </div>
            <button type="button" onClick={() => setSuccess("")}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* Upload / Edit Form */}
        <section className="glass-card mt-6 p-6">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#1E262C]">
              {editingDoc
                ? t("admin.rag.editHeading")
                : t("admin.rag.uploadHeading")}
            </h2>
            {editingDoc && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#1E262C] underline decoration-[#5CE1E6]"
              >
                {t("admin.rag.actions.cancel")}
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#1E262C]">
                {t("admin.rag.fields.title")} *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("admin.rag.placeholders.title")}
                disabled={submitting}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#1E262C]">
                {editingDoc
                  ? t("admin.rag.fields.replaceFile")
                  : `${t("admin.rag.fields.file")} *`}
              </label>
              <input
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                disabled={submitting}
                className="glass-input block w-full px-3 py-2 text-xs text-[#1E262C] file:mr-3 file:rounded-full file:border-0 file:bg-[#1E262C] file:px-3.5 file:py-1.5 file:text-xs file:font-semibold file:text-[#7FFFD4]"
              />
              {editingDoc && !selectedFile && (
                <p className="mt-1 text-[11px] text-[#455A64]">
                  Current file: {editingDoc.originalFileName}
                </p>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-[#1E262C]">
                {t("admin.rag.fields.description")}
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("admin.rag.placeholders.description")}
                disabled={submitting}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#1E262C]">
                {t("admin.rag.fields.category")}
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as RagCategory | "auto")
                }
                disabled={submitting}
                className={inputClass}
              >
                <option value="auto">{t("admin.rag.categories.auto")}</option>
                <option value="legal">{t("admin.rag.categories.legal")}</option>
                <option value="psychological">
                  {t("admin.rag.categories.psychological")}
                </option>
                <option value="medical">
                  {t("admin.rag.categories.medical")}
                </option>
                <option value="safety">
                  {t("admin.rag.categories.safety")}
                </option>
                <option value="general_support">
                  {t("admin.rag.categories.general_support")}
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#1E262C]">
                {t("admin.rag.fields.language")}
              </label>
              <select
                value={language}
                onChange={(e) =>
                  setLanguage(e.target.value as Language | "auto")
                }
                disabled={submitting}
                className={inputClass}
              >
                <option value="auto">{t("admin.rag.languages.auto")}</option>
                <option value="en">{t("admin.rag.languages.en")}</option>
                <option value="am">{t("admin.rag.languages.am")}</option>
                <option value="om">{t("admin.rag.languages.om")}</option>
                <option value="ti">{t("admin.rag.languages.ti")}</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-6 md:col-span-2">
              <label className="flex items-center gap-2 text-xs font-medium text-[#1E262C]">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                  className="h-4 w-4 accent-[#1E262C]"
                />
                {t("admin.rag.fields.approved")}
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-[#1E262C]">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 accent-[#1E262C]"
                />
                {t("admin.rag.fields.active")}
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="glass-pill-glow ml-auto inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
              >
                <Upload size={16} />
                {submitting
                  ? t("admin.rag.actions.uploading")
                  : editingDoc
                    ? t("admin.rag.actions.save")
                    : t("admin.rag.actions.upload")}
              </button>
            </div>
          </form>
        </section>

        {/* Filters + Document List */}
        <section className="glass-card mt-8 p-6">
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#455A64]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("admin.rag.placeholders.search")}
                className={`${inputClass} pl-9`}
              />
            </div>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className={inputClass}
            >
              <option value="">All statuses</option>
              <option value="ready">{t("admin.rag.status.ready")}</option>
              <option value="processing">
                {t("admin.rag.status.processing")}
              </option>
              <option value="failed">{t("admin.rag.status.failed")}</option>
            </select>

            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className={inputClass}
            >
              <option value="">All categories</option>
              <option value="legal">{t("admin.rag.categories.legal")}</option>
              <option value="psychological">
                {t("admin.rag.categories.psychological")}
              </option>
              <option value="medical">{t("admin.rag.categories.medical")}</option>
              <option value="safety">{t("admin.rag.categories.safety")}</option>
              <option value="general_support">
                {t("admin.rag.categories.general_support")}
              </option>
            </select>

            <select
              value={filterLanguage}
              onChange={(e) => setFilterLanguage(e.target.value)}
              className={inputClass}
            >
              <option value="">All languages</option>
              <option value="en">{t("admin.rag.languages.en")}</option>
              <option value="am">{t("admin.rag.languages.am")}</option>
              <option value="om">{t("admin.rag.languages.om")}</option>
              <option value="ti">{t("admin.rag.languages.ti")}</option>
            </select>
          </div>

          {loading ? (
            <div className="py-14 text-center text-sm text-[#455A64]">
              {t("common.loading")}
            </div>
          ) : documents.length === 0 ? (
            <div className="glass-subcard border-dashed py-12 text-center text-sm text-[#455A64]">
              {t("admin.rag.empty")}
            </div>
          ) : (
            <div className="space-y-4">
              {documents.map((doc) => {
                const isRetrievable =
                  doc.status === "ready" && doc.approved && doc.active;
                return (
                  <article
                    key={doc._id}
                    className="glass-subcard p-5 transition hover:border-[#5CE1E6]"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText size={17} className="text-[#5CE1E6]" />
                          <h3 className="text-base font-bold text-[#1E262C]">
                            {doc.title}
                          </h3>
                          <span className="rounded-full border border-white/50 bg-white/45 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[#1E262C]">
                            {doc.fileType}
                          </span>
                          <span className="rounded-full border border-[#7FFFD4]/60 bg-white/45 px-2.5 py-0.5 text-[11px] font-semibold text-[#1E262C]">
                            {t(`admin.rag.categories.${doc.category}`)}
                          </span>
                          <span className="rounded-full border border-white/50 bg-white/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#455A64]">
                            {t(`admin.rag.languages.${doc.language}`)}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              doc.status === "ready"
                                ? "border border-[#7FFFD4] bg-[#1E262C] text-[#7FFFD4]"
                                : doc.status === "failed"
                                  ? "bg-red-100/80 text-red-800"
                                  : "bg-amber-100/80 text-amber-800"
                            }`}
                          >
                            {t(`admin.rag.status.${doc.status}`)}
                          </span>
                          {!isRetrievable && (
                            <span className="rounded-full bg-white/50 px-2.5 py-0.5 text-[11px] font-semibold text-[#455A64]">
                              Not retrieved
                            </span>
                          )}
                        </div>

                        {doc.description && (
                          <p className="mt-2 text-sm text-[#455A64]">
                            {doc.description}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#455A64]">
                          <span>File: {doc.originalFileName}</span>
                          <span>Chunks: {doc.chunkCount}</span>
                          <span>Chars: {doc.extractedCharCount ?? 0}</span>
                          <span>
                            Embedder: {doc.embeddingModel || "pending"}
                          </span>
                          <span>
                            Admin: {doc.uploadedByAdminName} (
                            {doc.uploadedByAdminId})
                          </span>
                          <span>
                            Uploaded:{" "}
                            {new Date(doc.createdAt).toLocaleString()}
                          </span>
                        </div>

                        {doc.status === "failed" && doc.errorMessage && (
                          <div className="mt-3 rounded-xl border border-red-300/60 bg-red-50/75 px-3 py-2 text-xs text-red-800">
                            <strong>Processing error:</strong>{" "}
                            {doc.errorMessage}
                          </div>
                        )}
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleApproved(doc)}
                          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                            doc.approved
                              ? "border border-[#7FFFD4]/70 bg-white/50 text-[#1E262C]"
                              : "glass-pill-secondary text-[#455A64]"
                          }`}
                        >
                          {doc.approved
                            ? t("admin.rag.status.approved")
                            : t("admin.rag.actions.approve")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleActive(doc)}
                          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                            doc.active
                              ? "glass-pill-glow"
                              : "glass-pill-secondary text-[#455A64]"
                          }`}
                        >
                          {doc.active
                            ? t("admin.rag.status.active")
                            : t("admin.rag.actions.activate")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleOpenPreview(doc)}
                          className="glass-pill-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#1E262C]"
                        >
                          <Layers size={13} />
                          {t("admin.rag.actions.viewChunks")}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void downloadRagDocumentFile(
                              doc._id,
                              doc.originalFileName,
                            )
                          }
                          className="glass-pill-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#1E262C]"
                        >
                          <Download size={13} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartEdit(doc)}
                          className="glass-pill-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#1E262C]"
                        >
                          <Pencil size={13} />
                          {t("admin.rag.actions.edit")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleReprocess(doc)}
                          className="glass-pill-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#1E262C]"
                        >
                          <RefreshCw size={13} />
                          {t("admin.rag.actions.reprocess")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDelete(doc)}
                          className="inline-flex items-center gap-1 rounded-full border border-red-300/60 bg-red-50/75 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100/80"
                        >
                          <Trash2 size={13} />
                          {t("admin.rag.actions.delete")}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Chunks Preview Modal */}
        {previewDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E262C]/45 p-4 backdrop-blur-sm">
            <div className="glass-card-elevated flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/35 px-6 py-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#455A64]">
                    <Eye size={13} className="mr-1 inline text-[#5CE1E6]" />
                    Indexed Vector Chunks
                  </p>
                  <h3 className="text-lg font-bold text-[#1E262C]">
                    {previewDoc.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-full p-2 text-[#455A64] hover:bg-white/40"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-white/15 p-6">
                {loadingPreview ? (
                  <p className="text-sm text-[#455A64]">Loading chunks...</p>
                ) : previewChunks.length === 0 ? (
                  <p className="text-sm text-[#455A64]">
                    No indexed chunks found for this document.
                  </p>
                ) : (
                  previewChunks.map((chunk) => (
                    <div
                      key={chunk._id}
                      className="glass-subcard p-4"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#455A64]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#1E262C]">
                            Chunk #{chunk.chunkIndex + 1}
                          </span>
                          {chunk.sectionTitle && (
                            <span className="rounded-full border border-[#7FFFD4]/60 bg-white/50 px-2 py-0.5 text-[10px] font-semibold text-[#1E262C]">
                              {chunk.sectionTitle}
                            </span>
                          )}
                          <span className="rounded-full border border-white/50 bg-white/40 px-2 py-0.5 text-[10px] font-semibold uppercase text-[#455A64]">
                            {chunk.category}
                          </span>
                          {chunk.metadata?.pageNumber && (
                            <span className="rounded-full border border-white/50 bg-white/40 px-2 py-0.5 text-[10px] font-semibold text-[#455A64]">
                              Page {chunk.metadata.pageNumber}
                              {chunk.metadata?.pageEnd &&
                              chunk.metadata.pageEnd !== chunk.metadata.pageNumber
                                ? `–${chunk.metadata.pageEnd}`
                                : ""}
                            </span>
                          )}
                        </div>
                        <span>
                          {chunk.charCount} chars · ~{chunk.tokenEstimate} tokens ·{" "}
                          {chunk.embeddingModel}
                          {chunk.embeddingDimensions
                            ? ` (${chunk.embeddingDimensions}d)`
                            : ""}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-sm leading-6 text-[#1E262C]">
                        {chunk.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
