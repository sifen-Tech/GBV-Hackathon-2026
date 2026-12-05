import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, RefreshCw, Shield } from "lucide-react";
import { adminFetch } from "../../features/admin/api";
import {
  API_BASE_URL,
  CIVIC_REPORT_STATUSES,
  CivicReportStatus,
} from "../../features/civic/constants";
import DictationButton from "../../features/civic/DictationButton";
import TranslatedText from "../../features/civic/TranslatedText";
import "../../features/civic/civic.css";

interface CivicReportItem {
  _id: string;
  refCode: string;
  category: string;
  description: string;
  incidentDate: string;
  region: string;
  anonymous: boolean;
  reporterId?: string;
  status: CivicReportStatus;
  reviewerNote?: string;
  evidence?: {
    filename: string;
    originalName: string;
    mimeType: string;
    size: number;
  };
  createdAt: string;
}

export default function AdminCivicReports() {
  const { t } = useTranslation();
  const [reports, setReports] = useState<CivicReportItem[]>([]);
  const [selected, setSelected] = useState<CivicReportItem | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [nextStatus, setNextStatus] = useState<CivicReportStatus>("under_review");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = statusFilter !== "all" ? `?status=${statusFilter}` : "";
      const data = await adminFetch<{ reports: CivicReportItem[] }>(
        `/api/admin/civic-reports${qs}`,
      );
      setReports(data.reports || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, t]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  function selectReport(item: CivicReportItem) {
    setSelected(item);
    setNextStatus(item.status);
    setNote(item.reviewerNote || "");
    setConfirmCloseOpen(false);
  }

  async function commitStatusUpdate() {
    if (!selected) return;
    setSaving(true);
    setError("");
    try {
      const data = await adminFetch<{ report: CivicReportItem }>(
        `/api/admin/civic-reports/${selected._id}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus, note: note.trim() }),
        },
      );
      setSelected(data.report);
      setConfirmCloseOpen(false);
      await loadReports();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    } finally {
      setSaving(false);
    }
  }

  function requestStatusSave() {
    if (!selected) return;
    if (note.trim().length < 3) {
      setError(t("member4.adminCivic.noteRequired"));
      return;
    }
    if (nextStatus === "closed" && selected.status !== "closed") {
      setConfirmCloseOpen(true);
      return;
    }
    void commitStatusUpdate();
  }

  async function downloadEvidence(reportId: string, originalName: string) {
    try {
      const token = localStorage.getItem("adminToken");
      const res = await fetch(
        `${API_BASE_URL}/api/admin/civic-reports/${reportId}/evidence`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
      );
      if (!res.ok) throw new Error(t("member4.common.errorFallback"));
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = originalName || "evidence";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("member4.common.errorFallback"),
      );
    }
  }

  return (
    <main className="civic-scope min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-10">
        <header className="flex flex-col gap-4 rounded-2xl border-2 border-[#DCE9D8] bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] text-[#176B3A]">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[#173B28]">
                {t("member4.adminCivic.title")}
              </h1>
              <p className="mt-1 text-sm text-[#55705D]">
                {t("member4.adminCivic.subtitle")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label={t("member4.common.allStatuses")}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border-2 border-[#C8DDC2] bg-[#FAFBF7] px-3 py-2 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
            >
              <option value="all">{t("member4.common.allStatuses")}</option>
              {CIVIC_REPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`member4.statuses.${s}`)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="civic-btn civic-btn-secondary px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E] focus:ring-offset-2"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t("member4.common.refresh")}
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#E8CFC5] bg-[#FFF7F3] px-4 py-3 text-sm text-[#844431]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="civic-btn civic-btn-secondary px-3 py-1.5 text-xs"
            >
              {t("member4.common.tryAgain")}
            </button>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="space-y-3 lg:col-span-5">
            {loading ? (
              <div className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-6 text-sm text-[#55705D]">
                {t("member4.adminCivic.loading")}
              </div>
            ) : reports.length === 0 ? (
              <div className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-6 text-center">
                <h2 className="text-sm font-semibold text-[#173B28]">
                  {t("member4.adminCivic.emptyTitle")}
                </h2>
                <p className="mt-1 text-xs text-[#55705D]">
                  {t("member4.adminCivic.emptyHint")}
                </p>
                {statusFilter !== "all" && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("all")}
                    className="civic-btn civic-btn-secondary mt-3 px-3 py-1.5 text-xs"
                  >
                    {t("member4.common.allStatuses")}
                  </button>
                )}
              </div>
            ) : (
              reports.map((item) => (
                <button
                  key={item._id}
                  type="button"
                  onClick={() => selectReport(item)}
                  className={`min-h-[44px] w-full rounded-2xl border-2 p-4 text-left focus:outline-none focus:ring-2 focus:ring-[#2F8F4E] ${
                    selected?._id === item._id
                      ? "border-[#2F8F4E] bg-[#E7F1E3]"
                      : "border-[#DCE9D8] bg-white hover:border-[#B7D7AC]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#176B3A]">
                      {item.refCode}
                    </span>
                    <span className="rounded-full border border-[#C8DDC2] bg-[#F2F7EF] px-2.5 py-0.5 text-xs font-semibold text-[#173B28]">
                      {t(`member4.statuses.${item.status}`)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-[#173B28]">
                    {t(`member4.categories.${item.category}`, {
                      defaultValue: item.category,
                    })}{" "}
                    — {item.region}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-[#55705D]">
                    {item.description}
                  </p>
                </button>
              ))
            )}
          </section>

          <section className="lg:col-span-7">
            {!selected ? (
              <div className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-8 text-center text-sm text-[#55705D]">
                {t("member4.adminCivic.selectPrompt")}
              </div>
            ) : (
              <article className="rounded-2xl border-2 border-[#DCE9D8] bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF4EB] pb-4">
                  <div>
                    <p className="font-mono text-sm font-bold text-[#176B3A]">
                      {selected.refCode}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-[#173B28]">
                      {t(`member4.categories.${selected.category}`, {
                        defaultValue: selected.category,
                      })}
                    </h2>
                  </div>
                  <span className="rounded-full border border-[#C8DDC2] bg-[#E7F1E3] px-3 py-1 text-xs font-semibold uppercase text-[#176B3A]">
                    {t(`member4.statuses.${selected.status}`)}
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[#55705D]">
                      {t("member4.adminCivic.regionLabel")}
                    </dt>
                    <dd className="font-medium text-[#173B28]">{selected.region}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#55705D]">
                      {t("member4.adminCivic.dateLabel")}
                    </dt>
                    <dd className="font-medium text-[#173B28]">
                      {new Date(selected.incidentDate).toLocaleDateString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#55705D]">
                      {t("member4.adminCivic.submissionLabel")}
                    </dt>
                    <dd className="font-medium text-[#173B28]">
                      {selected.anonymous
                        ? t("member4.adminCivic.anonymousValue")
                        : t("member4.adminCivic.namedValue", {
                            id: selected.reporterId || "—",
                          })}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <p className="text-xs text-[#55705D]">
                    {t("member4.adminCivic.descriptionLabel")}
                  </p>
                  <div className="mt-1 whitespace-pre-wrap rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4 text-sm text-[#244C33]">
                    <TranslatedText
                      text={selected.description}
                      contentType="civic"
                      contentId={selected._id}
                      field="description"
                      isAdmin
                    />
                  </div>
                </div>

                {selected.evidence && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] p-3">
                    <div className="flex items-center gap-2 text-sm text-[#173B28]">
                      <FileText className="h-4 w-4 text-[#176B3A]" aria-hidden="true" />
                      <span>{selected.evidence.originalName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void downloadEvidence(
                          selected._id,
                          selected.evidence!.originalName,
                        )
                      }
                      className="civic-btn civic-btn-secondary px-3 py-1.5 text-xs"
                    >
                      {t("member4.adminCivic.downloadEvidence")}
                    </button>
                  </div>
                )}

                <div className="mt-6 space-y-3 border-t border-[#EEF4EB] pt-5">
                  <h3 className="text-sm font-semibold text-[#173B28]">
                    {t("member4.adminCivic.updateHeading")}
                  </h3>
                  <select
                    aria-label={t("member4.adminCivic.updateHeading")}
                    value={nextStatus}
                    onChange={(e) =>
                      setNextStatus(e.target.value as CivicReportStatus)
                    }
                    className="min-h-[44px] w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3 py-2 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                  >
                    {CIVIC_REPORT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`member4.statuses.${s}`)}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    placeholder={t("member4.adminCivic.notePlaceholder")}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#DCE9D8] bg-[#FAFBF7] px-3 py-2 text-sm text-[#173B28] focus:outline-none focus:ring-2 focus:ring-[#2F8F4E]"
                  />
                  <DictationButton
                    value={note}
                    onChange={setNote}
                    disabled={saving}
                  />

                  {confirmCloseOpen ? (
                    <div
                      role="dialog"
                      aria-modal="false"
                      className="rounded-xl border-2 border-[#9A4733] bg-[#FFF7F3] p-4"
                    >
                      <p className="text-sm font-semibold text-[#844431]">
                        {t("member4.adminCivic.confirmCloseTitle")}
                      </p>
                      <p className="mt-1 text-xs text-[#55705D]">
                        {t("member4.adminCivic.confirmCloseBody")}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void commitStatusUpdate()}
                          className="civic-btn civic-btn-danger px-4 py-2 text-xs"
                        >
                          {t("member4.adminCivic.confirmCloseBtn")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCloseOpen(false)}
                          className="civic-btn civic-btn-secondary px-4 py-2 text-xs"
                        >
                          {t("member4.common.cancel")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={requestStatusSave}
                      className="civic-btn civic-btn-primary px-5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#2F8F4E] focus:ring-offset-2"
                    >
                      {saving
                        ? t("member4.adminCivic.savingBtn")
                        : t("member4.adminCivic.saveBtn")}
                    </button>
                  )}
                </div>
              </article>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
