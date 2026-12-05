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
    "w-full rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] px-4 py-2.5 text-sm text-[#173B28] outline-none transition focus:border-[#2F8F4E] focus:bg-white focus:ring-2 focus:ring-[#2F8F4E]/15";

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        {/* Header */}
        <header className="rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2F8F4E]">
                {t("admin.rag.eyebrow")}
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#173B28] sm:text-3xl">
                {t("admin.rag.title")}
              </h1>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#5C7764]">
                {t("admin.rag.description")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDocuments()}
              className="inline-flex items-center gap-2 self-start rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] px-4 py-2.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#E7F1E3]"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              {t("admin.dashboard.refresh")}
            </button>
          </div>

          {/* Stats */}
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4">
              <p className="text-xs font-medium text-[#5C7764]">
                {t("admin.rag.stats.total")}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#173B28]">
                {summary.total}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE9D8] bg-[#E7F1E3]/60 p-4">
              <p className="text-xs font-medium text-[#176B3A]">
                {t("admin.rag.stats.retrievable")}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#176B3A]">
                {summary.retrievable}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4">
              <p className="text-xs font-medium text-[#5C7764]">
                {t("admin.rag.stats.chunks")}
              </p>
              <p className="mt-1 text-2xl font-bold text-[#173B28]">
                {summary.totalChunks}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4">
              <p className="text-xs font-medium text-[#5C7764]">
                {t("admin.rag.stats.failed")}
              </p>
              <p className="mt-1 text-2xl font-bold text-red-700">
                {summary.failed}
              </p>
            </div>
          </div>

          <p className="mt-4 flex items-center gap-2 text-xs text-[#176B3A]">
            <ShieldCheck size={15} className="shrink-0 text-[#2F8F4E]" />
            <span>{t("admin.rag.onlyApprovedNote")}</span>
          </p>
        </header>

        {/* Alerts */}
        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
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
            className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-[#BBD8C0] bg-[#E7F1E3] px-4 py-3 text-sm text-[#173B28]"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                size={18}
                className="mt-0.5 shrink-0 text-[#2F8F4E]"
              />
              <span>{success}</span>
            </div>
            <button type="button" onClick={() => setSuccess("")}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* Upload / Edit Form */}
        <section className="mt-6 rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#173B28]">
              {editingDoc
                ? t("admin.rag.editHeading")
                : t("admin.rag.uploadHeading")}
            </h2>
            {editingDoc && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#176B3A] hover:underline"
              >
                {t("admin.rag.actions.cancel")}
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#173B28]">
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
              <label className="mb-1.5 block text-xs font-semibold text-[#173B28]">
                {editingDoc
                  ? t("admin.rag.fields.replaceFile")
                  : `${t("admin.rag.fields.file")} *`}
              </label>
              <input
                type="file"
                accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                disabled={submitting}
                className="block w-full rounded-xl border border-[#C9DCCB] bg-[#FAFBF7] px-3 py-2 text-xs text-[#173B28] file:mr-3 file:rounded-lg file:border-0 file:bg-[#E7F1E3] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#176B3A] hover:file:bg-[#d7ead0]"
              />
              {editingDoc && !selectedFile && (
                <p className="mt-1 text-[11px] text-[#5C7764]">
                  Current file: {editingDoc.originalFileName}
                </p>
              )}
            </div>

            <div className="md:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-[#173B28]">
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
              <label className="mb-1.5 block text-xs font-semibold text-[#173B28]">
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
              <label className="mb-1.5 block text-xs font-semibold text-[#173B28]">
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
              <label className="flex items-center gap-2 text-xs font-medium text-[#173B28]">
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => setApproved(e.target.checked)}
                  className="h-4 w-4 accent-[#2F8F4E]"
                />
                {t("admin.rag.fields.approved")}
              </label>

              <label className="flex items-center gap-2 text-xs font-medium text-[#173B28]">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="h-4 w-4 accent-[#2F8F4E]"
                />
                {t("admin.rag.fields.active")}
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="ml-auto inline-flex items-center gap-2 rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#176B3A] disabled:opacity-60"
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
        <section className="mt-8 rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm">
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#718575]"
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
            <div className="py-14 text-center text-sm text-[#5C7764]">
              {t("common.loading")}
            </div>
          ) : documents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#C9DCCB] bg-[#FAFBF7] py-12 text-center text-sm text-[#5C7764]">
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
                    className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-5 transition hover:border-[#BBD8C0]"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText size={17} className="text-[#2F8F4E]" />
                          <h3 className="text-base font-bold text-[#173B28]">
                            {doc.title}
                          </h3>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold uppercase text-[#176B3A] border border-[#DCE9D8]">
                            {doc.fileType}
                          </span>
                          <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#176B3A]">
                            {t(`admin.rag.categories.${doc.category}`)}
                          </span>
                          <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5C7764] border border-[#DCE9D8]">
                            {t(`admin.rag.languages.${doc.language}`)}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              doc.status === "ready"
                                ? "bg-[#2F8F4E] text-white"
                                : doc.status === "failed"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {t(`admin.rag.status.${doc.status}`)}
                          </span>
                          {!isRetrievable && (
                            <span className="rounded-full bg-gray-200 px-2.5 py-0.5 text-[11px] font-semibold text-gray-700">
                              Not retrieved
                            </span>
                          )}
                        </div>

                        {doc.description && (
                          <p className="mt-2 text-sm text-[#5C7764]">
                            {doc.description}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#718575]">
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
                          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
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
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            doc.approved
                              ? "bg-[#E7F1E3] text-[#176B3A] hover:bg-[#d5e8cf]"
                              : "border border-[#C9DCCB] bg-white text-[#5C7764] hover:bg-[#E7F1E3]"
                          }`}
                        >
                          {doc.approved
                            ? t("admin.rag.status.approved")
                            : t("admin.rag.actions.approve")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleActive(doc)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            doc.active
                              ? "bg-[#2F8F4E] text-white hover:bg-[#176B3A]"
                              : "border border-[#C9DCCB] bg-white text-[#5C7764] hover:bg-[#E7F1E3]"
                          }`}
                        >
                          {doc.active
                            ? t("admin.rag.status.active")
                            : t("admin.rag.actions.activate")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleOpenPreview(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C9DCCB] bg-white px-3 py-1.5 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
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
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C9DCCB] bg-white px-3 py-1.5 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
                        >
                          <Download size={13} />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleStartEdit(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C9DCCB] bg-white px-3 py-1.5 text-xs font-semibold text-[#173B28] hover:bg-[#E7F1E3]"
                        >
                          <Pencil size={13} />
                          {t("admin.rag.actions.edit")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleReprocess(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#C9DCCB] bg-white px-3 py-1.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                        >
                          <RefreshCw size={13} />
                          {t("admin.rag.actions.reprocess")}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDelete(doc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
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
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#173B28]/50 p-4 backdrop-blur-sm">
            <div className="max-h-[85vh] w-full max-w-3xl overflow-hidden rounded-2xl border border-[#DCE9D8] bg-white shadow-2xl flex flex-col">
              <div className="flex items-center justify-between border-b border-[#DCE9D8] px-6 py-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#2F8F4E]">
                    <Eye size={13} className="mr-1 inline" />
                    Indexed Vector Chunks
                  </p>
                  <h3 className="text-lg font-bold text-[#173B28]">
                    {previewDoc.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-2 text-[#5C7764] hover:bg-[#E7F1E3]"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-3 bg-[#FAFBF7]">
                {loadingPreview ? (
                  <p className="text-sm text-[#5C7764]">Loading chunks...</p>
                ) : previewChunks.length === 0 ? (
                  <p className="text-sm text-[#5C7764]">
                    No indexed chunks found for this document.
                  </p>
                ) : (
                  previewChunks.map((chunk) => (
                    <div
                      key={chunk._id}
                      className="rounded-xl border border-[#DCE9D8] bg-white p-4"
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#718575]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[#176B3A]">
                            Chunk #{chunk.chunkIndex + 1}
                          </span>
                          {chunk.sectionTitle && (
                            <span className="rounded-full bg-[#E7F1E3] px-2 py-0.5 text-[10px] font-semibold text-[#176B3A]">
                              {chunk.sectionTitle}
                            </span>
                          )}
                          <span className="rounded-full border border-[#DCE9D8] bg-[#FAFBF7] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#5C7764]">
                            {chunk.category}
                          </span>
                          {chunk.metadata?.pageNumber && (
                            <span className="rounded-full border border-[#DCE9D8] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5C7764]">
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
                      <p className="whitespace-pre-wrap text-sm leading-6 text-[#173B28]">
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
