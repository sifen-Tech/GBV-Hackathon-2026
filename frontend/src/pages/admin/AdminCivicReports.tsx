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
    <main className="civic-scope min-h-screen bg-transparent text-[#1E262C]">
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-10">
        <header className="glass-card-elevated flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#7FFFD4]/60 bg-[#1E262C] text-[#7FFFD4]">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[#1E262C]">
                {t("member4.adminCivic.title")}
              </h1>
              <p className="mt-1 text-sm text-[#455A64]">
                {t("member4.adminCivic.subtitle")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label={t("member4.common.allStatuses")}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="glass-input min-h-[44px] px-3 py-2 text-sm text-[#1E262C]"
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
              className="civic-btn civic-btn-secondary px-4 py-2 text-sm"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {t("member4.common.refresh")}
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="glass-subcard mt-5 flex flex-wrap items-center justify-between gap-2 border-red-300/60 bg-red-50/75 px-4 py-3 text-sm text-red-800"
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
              <div className="glass-card p-6 text-sm text-[#455A64]">
                {t("member4.adminCivic.loading")}
              </div>
            ) : reports.length === 0 ? (
              <div className="glass-card p-6 text-center">
                <h2 className="text-sm font-semibold text-[#1E262C]">
                  {t("member4.adminCivic.emptyTitle")}
                </h2>
                <p className="mt-1 text-xs text-[#455A64]">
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
                  className={`min-h-[44px] w-full rounded-2xl border p-4 text-left backdrop-blur-md transition focus:outline-none focus:ring-2 focus:ring-[#5CE1E6] ${
                    selected?._id === item._id
                      ? "border-[#5CE1E6] bg-white/45 shadow-[0_0_20px_rgba(92,225,230,0.22)]"
                      : "border-white/40 bg-white/22 hover:bg-white/35"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#1E262C]">
                      {item.refCode}
                    </span>
                    <span className="rounded-full border border-[#7FFFD4]/60 bg-white/45 px-2.5 py-0.5 text-xs font-semibold text-[#1E262C]">
                      {t(`member4.statuses.${item.status}`)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-[#1E262C]">
                    {t(`member4.categories.${item.category}`, {
                      defaultValue: item.category,
                    })}{" "}
                    — {item.region}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-[#455A64]">
                    {item.description}
                  </p>
                </button>
              ))
            )}
          </section>

          <section className="lg:col-span-7">
            {!selected ? (
              <div className="glass-card p-8 text-center text-sm text-[#455A64]">
                {t("member4.adminCivic.selectPrompt")}
              </div>
            ) : (
              <article className="glass-card p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/35 pb-4">
                  <div>
                    <p className="font-mono text-sm font-bold text-[#1E262C]">
                      {selected.refCode}
                    </p>
                    <h2 className="mt-1 text-lg font-semibold text-[#1E262C]">
                      {t(`member4.categories.${selected.category}`, {
                        defaultValue: selected.category,
                      })}
                    </h2>
                  </div>
                  <span className="rounded-full border border-[#7FFFD4]/70 bg-white/50 px-3 py-1 text-xs font-semibold uppercase text-[#1E262C]">
                    {t(`member4.statuses.${selected.status}`)}
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[#455A64]">
                      {t("member4.adminCivic.regionLabel")}
                    </dt>
                    <dd className="font-medium text-[#1E262C]">{selected.region}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#455A64]">
                      {t("member4.adminCivic.dateLabel")}
                    </dt>
                    <dd className="font-medium text-[#1E262C]">
                      {new Date(selected.incidentDate).toLocaleDateString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#455A64]">
                      {t("member4.adminCivic.submissionLabel")}
                    </dt>
                    <dd className="font-medium text-[#1E262C]">
                      {selected.anonymous
                        ? t("member4.adminCivic.anonymousValue")
                        : t("member4.adminCivic.namedValue", {
                            id: selected.reporterId || "—",
                          })}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <p className="text-xs text-[#455A64]">
                    {t("member4.adminCivic.descriptionLabel")}
                  </p>
                  <div className="glass-subcard mt-1 whitespace-pre-wrap p-4 text-sm text-[#1E262C]">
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
                  <div className="glass-subcard mt-4 flex flex-wrap items-center justify-between gap-2 p-3">
                    <div className="flex items-center gap-2 text-sm text-[#1E262C]">
                      <FileText className="h-4 w-4 text-[#5CE1E6]" aria-hidden="true" />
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

                <div className="mt-6 space-y-3 border-t border-white/35 pt-5">
                  <h3 className="text-sm font-semibold text-[#1E262C]">
                    {t("member4.adminCivic.updateHeading")}
                  </h3>
                  <select
                    aria-label={t("member4.adminCivic.updateHeading")}
                    value={nextStatus}
                    onChange={(e) =>
                      setNextStatus(e.target.value as CivicReportStatus)
                    }
                    className="glass-input min-h-[44px] w-full px-3 py-2 text-sm text-[#1E262C]"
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
                    className="glass-input w-full px-3 py-2 text-sm text-[#1E262C]"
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
                      className="glass-subcard border-red-300/70 bg-red-50/75 p-4"
                    >
                      <p className="text-sm font-semibold text-red-800">
                        {t("member4.adminCivic.confirmCloseTitle")}
                      </p>
                      <p className="mt-1 text-xs text-[#455A64]">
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
                      className="civic-btn civic-btn-primary px-5 py-2.5 text-sm"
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
