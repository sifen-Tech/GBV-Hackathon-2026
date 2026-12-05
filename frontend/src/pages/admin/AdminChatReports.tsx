import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Eye,
  Flag,
  History,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from "lucide-react";
import {
  adminGetChatReportDetail,
  adminGetChatReports,
  adminUpdateChatReport,
  CHAT_REPORT_CATEGORIES,
  CHAT_REPORT_STATUSES,
  type ChatReportAdminAction,
  type ChatReportDetailResponse,
  type ChatReportItem,
  type ChatReportStatus,
  type ChatReportSummaryCounts,
} from "../../api/chatReportApi";
import socket, { connectSocket } from "../../services/socket";

const STATUS_LABELS: Record<ChatReportStatus, string> = {
  pending: "Pending",
  under_review: "Under Review",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

const STATUS_BADGE_STYLES: Record<ChatReportStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  under_review: "border-sky-200 bg-sky-50 text-sky-800",
  resolved: "border-emerald-200 bg-[#E7F1E3] text-[#176B3A]",
  dismissed: "border-slate-200 bg-slate-100 text-slate-700",
};

const ADMIN_ACTION_LABELS: Record<ChatReportAdminAction, string> = {
  none: "No additional action",
  warning_issued: "Warning issued",
  conversation_flagged: "Conversation flagged",
  user_blocked: "Block user in conversation",
  user_unblocked: "Unblock user in conversation",
  advisor_deactivated: "Suspend advisor account",
  advisor_reactivated: "Reactivate advisor account",
  no_violation: "No violation found",
  other: "Other administrative decision",
};

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRoleLabel(role: "user" | "advisor"): string {
  return role === "advisor" ? "Advisor" : "User";
}

export default function AdminChatReports() {
  const [summary, setSummary] = useState<ChatReportSummaryCounts>({
    total: 0,
    pending: 0,
    under_review: 0,
    resolved: 0,
    dismissed: 0,
    blocked: 0,
  });
  const [reports, setReports] = useState<ChatReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [blockedOnly, setBlockedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Detail modal / drawer state
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] =
    useState<ChatReportDetailResponse | null>(null);
  const [nextStatus, setNextStatus] = useState<ChatReportStatus>("under_review");
  const [nextAdminAction, setNextAdminAction] =
    useState<ChatReportAdminAction>("none");
  const [adminNotes, setAdminNotes] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadReports = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const data = await adminGetChatReports({
        status: statusFilter,
        reporter_role: roleFilter,
        category: categoryFilter,
        blocked: blockedOnly ? "true" : undefined,
        search: searchQuery.trim() || undefined,
      });
      setSummary(data.summary);
      setReports(data.reports);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load chat reports.",
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, roleFilter, categoryFilter, blockedOnly, searchQuery]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  useEffect(() => {
    connectSocket();
    const joinWorkspace = () => {
      socket.emit("join_admin_workspace");
    };
    const handleNewReport = () => {
      void loadReports();
    };
    socket.on("connect", joinWorkspace);
    socket.on("chat_report_created", handleNewReport);
    if (socket.connected) {
      joinWorkspace();
    }
    return () => {
      socket.off("connect", joinWorkspace);
      socket.off("chat_report_created", handleNewReport);
    };
  }, [loadReports]);

  const openReportDetail = async (reportId: string) => {
    try {
      setDetailLoading(true);
      setError("");
      setFeedback("");
      const detail = await adminGetChatReportDetail(reportId);
      setSelectedDetail(detail);
      setNextStatus(detail.report.status);
      setNextAdminAction(detail.report.administrative_action || "none");
      setAdminNotes(detail.report.admin_notes || "");
      setActionNote("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load report details.",
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveDecision = async () => {
    if (!selectedDetail) return;
    try {
      setSaving(true);
      setError("");
      setFeedback("");

      await adminUpdateChatReport(selectedDetail.report.report_id, {
        status: nextStatus,
        administrative_action: nextAdminAction,
        admin_notes: adminNotes.trim(),
        action_note: actionNote.trim() || undefined,
        assign_to_me: true,
      });

      const refreshed = await adminGetChatReportDetail(
        selectedDetail.report.report_id,
      );
      setSelectedDetail(refreshed);
      setActionNote("");
      setFeedback("Report decision and audit history saved.");
      await loadReports();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update report.",
      );
    } finally {
      setSaving(false);
    }
  };

  const hasAdvisorInvolved = Boolean(
    selectedDetail &&
      (selectedDetail.report.reported_person.role === "advisor" ||
        selectedDetail.report.reporter.role === "advisor"),
  );

  return (
    <main className="min-h-screen bg-[#FAFBF7] text-[#173B28]">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-6 lg:px-10">
        {/* Header */}
        <header className="flex flex-col gap-4 rounded-2xl border border-[#DCE9D8] bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] text-[#176B3A]">
              <MessageSquareWarning size={22} aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[#173B28]">
                Chat Reports
              </h1>
              <p className="mt-1 text-sm text-[#55705D]">
                Monitor and investigate two-way misconduct reports between users
                and advisors.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadReports()}
            className="inline-flex items-center gap-2 self-start rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-4 py-2.5 text-sm font-medium text-[#176B3A] transition hover:bg-[#E7F1E3]"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            <span>Refresh</span>
          </button>
        </header>

        {/* Overview KPI cards */}
        <section
          aria-label="Chat reports overview"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6"
        >
          <div className="rounded-2xl border border-[#DCE9D8] bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[#55705D]">
              <span>Total reports</span>
              <Flag size={15} className="text-[#176B3A]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#173B28]">
              {summary.total}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-amber-700">
              <span>Pending</span>
              <Clock size={15} />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-800">
              {summary.pending}
            </p>
          </div>

          <div className="rounded-2xl border border-sky-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-sky-700">
              <span>Under review</span>
              <Eye size={15} />
            </div>
            <p className="mt-2 text-2xl font-bold text-sky-800">
              {summary.under_review}
            </p>
          </div>

          <div className="rounded-2xl border border-[#C8DDC2] bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[#176B3A]">
              <span>Resolved</span>
              <CheckCircle2 size={15} />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#176B3A]">
              {summary.resolved}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-600">
              <span>Dismissed</span>
              <X size={15} />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-700">
              {summary.dismissed}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setBlockedOnly((prev) => !prev)}
            className={`rounded-2xl border p-4 text-left transition ${
              blockedOnly
                ? "border-red-400 bg-red-50"
                : "border-red-200 bg-white hover:bg-red-50/40"
            }`}
          >
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-red-700">
              <span>Blocked users</span>
              <Ban size={15} />
            </div>
            <p className="mt-2 text-2xl font-bold text-red-800">
              {summary.blocked ?? 0}
            </p>
          </button>
        </section>

        {/* Filters */}
        <section className="rounded-2xl border border-[#DCE9D8] bg-white p-4">
          <div className="grid gap-3 md:grid-cols-5">
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B7C70]"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, participant, description..."
                className="h-11 w-full rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] pl-10 pr-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-11 rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
            >
              <option value="all">All statuses</option>
              {CHAT_REPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by direction"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-11 rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
            >
              <option value="all">All reporter roles</option>
              <option value="user">User reported Advisor</option>
              <option value="advisor">Advisor reported User</option>
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-11 rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
            >
              <option value="all">All categories</option>
              {CHAT_REPORT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <label className="flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3 text-sm text-[#173B28]">
              <input
                type="checkbox"
                checked={blockedOnly}
                onChange={(e) => setBlockedOnly(e.target.checked)}
                className="h-4 w-4 accent-red-600"
              />
              <span>Blocked users only</span>
            </label>
          </div>
        </section>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertTriangle size={17} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Reports Table */}
        <section className="overflow-hidden rounded-2xl border border-[#DCE9D8] bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E7EFE5] text-left text-sm">
              <thead className="bg-[#F3F7F1] text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                <tr>
                  <th className="px-4 py-3.5">Report ID</th>
                  <th className="px-4 py-3.5">Reporter</th>
                  <th className="px-4 py-3.5">Reporter Role</th>
                  <th className="px-4 py-3.5">Reported Person</th>
                  <th className="px-4 py-3.5">Reported Role</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4EB]">
                {loading ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-12 text-center text-sm text-[#6B7C70]"
                    >
                      Loading chat reports...
                    </td>
                  </tr>
                ) : reports.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-12 text-center text-sm text-[#6B7C70]"
                    >
                      No chat reports match the current filters.
                    </td>
                  </tr>
                ) : (
                  reports.map((report) => (
                    <tr
                      key={report._id}
                      className="transition hover:bg-[#FAFBF7]"
                    >
                      <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs font-semibold text-[#173B28]">
                        {report.report_id}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-[#173B28]">
                        {report.reporter.display_name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span className="inline-flex rounded-lg border border-[#DCE9D8] bg-[#FAFBF7] px-2 py-0.5 text-xs font-medium text-[#43614E]">
                          {formatRoleLabel(report.reporter_role)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-[#173B28]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{report.reported_person.display_name}</span>
                          {report.blocked_by_advisor && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                              <Ban size={10} />
                              Blocked by Advisor
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span className="inline-flex rounded-lg border border-[#DCE9D8] bg-[#FAFBF7] px-2 py-0.5 text-xs font-medium text-[#43614E]">
                          {formatRoleLabel(report.reported_user_role)}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#173B28]">
                        {report.report_category}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs text-[#6B7C70]">
                        {formatDateTime(report.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            STATUS_BADGE_STYLES[report.status]
                          }`}
                        >
                          {STATUS_LABELS[report.status]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => void openReportDetail(report.report_id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] px-3 py-1.5 text-xs font-semibold text-[#176B3A] transition hover:bg-[#d8e8d3]"
                        >
                          <Eye size={13} />
                          <span>View report</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Report Detail Modal */}
      {(detailLoading || selectedDetail) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Chat report details"
        >
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#DCE9D8] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E7EFE5] bg-[#FAFBF7] px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600">
                  <ShieldAlert size={20} />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-[#173B28]">
                    {selectedDetail
                      ? `Report ${selectedDetail.report.report_id}`
                      : "Loading report..."}
                  </h2>
                  {selectedDetail && (
                    <p className="text-xs text-[#6B7C70]">
                      Submitted {formatDateTime(selectedDetail.report.created_at)}{" "}
                      · Conversation{" "}
                      <span className="font-mono">
                        {selectedDetail.report.conversation_id}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedDetail(null);
                  setDetailLoading(false);
                }}
                aria-label="Close report details"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#6B7C70] transition hover:bg-[#E7F1E3] hover:text-[#173B28]"
              >
                <X size={19} />
              </button>
            </div>

            {detailLoading && !selectedDetail ? (
              <div className="p-12 text-center text-sm text-[#6B7C70]">
                Loading report details and conversation transcript...
              </div>
            ) : (
              selectedDetail && (
                <div className="flex-1 space-y-6 overflow-y-auto p-6">
                  {/* Privacy notice */}
                  <div className="flex items-start gap-2.5 rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-4 py-3 text-xs text-[#43614E]">
                    <Lock size={15} className="mt-0.5 shrink-0 text-[#176B3A]" />
                    <span>
                      Confidential survivor identities are protected. User
                      participants appear only by their pseudonymous SafeLink
                      session ID.
                    </span>
                  </div>

                  {/* Participants & Metadata */}
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#55705D]">
                        Reporter ({formatRoleLabel(selectedDetail.report.reporter_role)})
                      </p>
                      <p className="mt-1.5 text-sm font-semibold text-[#173B28]">
                        {selectedDetail.report.reporter.display_name}
                      </p>
                      {selectedDetail.report.reporter.advisor_email && (
                        <p className="mt-0.5 text-xs text-[#6B7C70]">
                          {selectedDetail.report.reporter.advisor_email} ·{" "}
                          {selectedDetail.report.reporter.advisor_type || "advisor"}
                        </p>
                      )}
                      {selectedDetail.report.reporter.privacy_protected && (
                        <p className="mt-1 text-xs text-[#6B7C70]">
                          Confidential profile details redacted by privacy policy
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#55705D]">
                        Reported Person (
                        {formatRoleLabel(selectedDetail.report.reported_user_role)})
                      </p>
                      <p className="mt-1.5 text-sm font-semibold text-[#173B28]">
                        {selectedDetail.report.reported_person.display_name}
                      </p>
                      {selectedDetail.report.reported_person.advisor_email && (
                        <p className="mt-0.5 text-xs text-[#6B7C70]">
                          {selectedDetail.report.reported_person.advisor_email} ·{" "}
                          {selectedDetail.report.reported_person.advisor_type ||
                            "advisor"}{" "}
                          ·{" "}
                          {selectedDetail.report.reported_person.advisor_active ===
                          false
                            ? "Inactive"
                            : "Active"}
                        </p>
                      )}
                      {selectedDetail.report.reported_person.privacy_protected && (
                        <p className="mt-1 text-xs text-[#6B7C70]">
                          Confidential profile details redacted by privacy policy
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Report Reason & Evidence */}
                  <div className="rounded-xl border border-[#DCE9D8] bg-white p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                          Category:
                        </span>{" "}
                        <span className="text-sm font-semibold text-[#173B28]">
                          {selectedDetail.report.report_category}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {selectedDetail.report.blocked_by_advisor && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700">
                            <Ban size={12} />
                            User Blocked by Advisor
                          </span>
                        )}
                        <span
                          className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
                            STATUS_BADGE_STYLES[selectedDetail.report.status]
                          }`}
                        >
                          {STATUS_LABELS[selectedDetail.report.status]}
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                        Description
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-[#173B28]">
                        {selectedDetail.report.report_description}
                      </p>
                    </div>

                    {selectedDetail.report.evidence?.note && (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#55705D]">
                          Reporter Evidence / Context Note
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-[#43614E]">
                          {selectedDetail.report.evidence.note}
                        </p>
                      </div>
                    )}

                    {selectedDetail.reported_message && (
                      <div className="rounded-xl border border-red-200 bg-red-50/70 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
                          Specifically Reported Message
                        </p>
                        <p className="mt-1 text-sm text-[#173B28]">
                          {selectedDetail.reported_message.text}
                        </p>
                        <p className="mt-1 text-[11px] text-[#6B7C70]">
                          Sender:{" "}
                          {formatRoleLabel(
                            selectedDetail.reported_message.sender,
                          )}{" "}
                          · {formatDateTime(selectedDetail.reported_message.timestamp)}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Related Conversation Transcript */}
                  <div className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#173B28]">
                        Related Conversation
                      </h3>
                      <span className="font-mono text-xs text-[#6B7C70]">
                        {selectedDetail.report.conversation_id}
                      </span>
                    </div>

                    {!selectedDetail.conversation ? (
                      <p className="text-xs text-[#6B7C70]">
                        Related conversation record is no longer available.
                      </p>
                    ) : selectedDetail.conversation.messages.length === 0 ? (
                      <p className="text-xs text-[#6B7C70]">
                        No messages in this conversation yet.
                      </p>
                    ) : (
                      <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                        {selectedDetail.conversation.messages.map((msg) => (
                          <div
                            key={msg.message_id}
                            className={`rounded-xl border p-3 text-xs ${
                              msg.is_reported_message
                                ? "border-red-300 bg-red-50"
                                : msg.sender === "advisor"
                                  ? "border-[#C8DDC2] bg-[#E7F1E3]/60"
                                  : "border-[#DCE9D8] bg-white"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#173B28]">
                                {formatRoleLabel(msg.sender)}
                                {msg.is_reported_message && (
                                  <span className="ml-2 rounded bg-red-600 px-1.5 py-0.5 text-[10px] text-white">
                                    Reported
                                  </span>
                                )}
                              </span>
                              <span className="text-[11px] text-[#6B7C70]">
                                {formatDateTime(msg.timestamp)}
                              </span>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-[#173B28]">
                              {msg.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Admin Decision & Status Form */}
                  <div className="rounded-xl border border-[#DCE9D8] bg-white p-4 space-y-4">
                    <div className="flex items-center gap-2">
                      <UserCheck size={17} className="text-[#176B3A]" />
                      <h3 className="text-sm font-semibold text-[#173B28]">
                        Administrative Decision
                      </h3>
                      {selectedDetail.report.assigned_admin_id && (
                        <span className="ml-auto text-xs text-[#6B7C70]">
                          Assigned to:{" "}
                          <span className="font-mono font-semibold text-[#173B28]">
                            {selectedDetail.report.assigned_admin_id}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <label
                          htmlFor="admin-report-status"
                          className="block text-xs font-semibold uppercase tracking-wide text-[#55705D]"
                        >
                          Report Status
                        </label>
                        <select
                          id="admin-report-status"
                          value={nextStatus}
                          onChange={(e) =>
                            setNextStatus(e.target.value as ChatReportStatus)
                          }
                          className="mt-1.5 h-11 w-full rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                        >
                          {CHAT_REPORT_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="admin-report-action"
                          className="block text-xs font-semibold uppercase tracking-wide text-[#55705D]"
                        >
                          Administrative Action
                        </label>
                        <select
                          id="admin-report-action"
                          value={nextAdminAction}
                          onChange={(e) =>
                            setNextAdminAction(
                              e.target.value as ChatReportAdminAction,
                            )
                          }
                          className="mt-1.5 h-11 w-full rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                        >
                          {(Object.keys(ADMIN_ACTION_LABELS) as ChatReportAdminAction[])
                            .filter((action) => {
                              if (
                                (action === "advisor_deactivated" ||
                                  action === "advisor_reactivated") &&
                                !hasAdvisorInvolved
                              ) {
                                return false;
                              }
                              return true;
                            })
                            .map((action) => (
                              <option key={action} value={action}>
                                {ADMIN_ACTION_LABELS[action]}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="admin-report-notes"
                        className="block text-xs font-semibold uppercase tracking-wide text-[#55705D]"
                      >
                        Admin Notes
                      </label>
                      <textarea
                        id="admin-report-notes"
                        rows={3}
                        value={adminNotes}
                        onChange={(e) => setAdminNotes(e.target.value)}
                        placeholder="Record investigation findings, rationale, or follow-up steps..."
                        className="mt-1.5 w-full rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3.5 py-2.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-action-note"
                        className="block text-xs font-semibold uppercase tracking-wide text-[#55705D]"
                      >
                        Action Log Entry Note (optional)
                      </label>
                      <input
                        id="admin-action-note"
                        type="text"
                        value={actionNote}
                        onChange={(e) => setActionNote(e.target.value)}
                        placeholder="Brief note for this action history entry..."
                        className="mt-1.5 h-10 w-full rounded-xl border border-[#C8DDC2] bg-[#FAFBF7] px-3.5 text-sm text-[#173B28] outline-none focus:border-[#2F8F4E]"
                      />
                    </div>

                    {feedback && (
                      <div className="rounded-xl border border-[#C8DDC2] bg-[#E7F1E3] px-3.5 py-2.5 text-xs font-medium text-[#176B3A]">
                        {feedback}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveDecision()}
                        className="rounded-xl bg-[#176B3A] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#12552E] disabled:opacity-50"
                      >
                        {saving ? "Saving..." : "Save Decision"}
                      </button>
                    </div>
                  </div>

                  {/* Action History */}
                  <div className="rounded-xl border border-[#DCE9D8] bg-[#FAFBF7] p-4">
                    <div className="mb-3 flex items-center gap-2">
                      <History size={16} className="text-[#176B3A]" />
                      <h3 className="text-sm font-semibold text-[#173B28]">
                        Action History
                      </h3>
                    </div>

                    {selectedDetail.report.action_history.length === 0 ? (
                      <p className="text-xs text-[#6B7C70]">
                        No actions recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {selectedDetail.report.action_history
                          .slice()
                          .reverse()
                          .map((entry) => (
                            <div
                              key={entry.action_id}
                              className="rounded-xl border border-[#DCE9D8] bg-white px-3.5 py-2.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-[#173B28]">
                                  {entry.from_status
                                    ? `${STATUS_LABELS[entry.from_status]} → ${
                                        STATUS_LABELS[entry.to_status]
                                      }`
                                    : `Submitted (${STATUS_LABELS[entry.to_status]})`}
                                  {entry.administrative_action &&
                                    entry.administrative_action !== "none" &&
                                    ` · ${
                                      ADMIN_ACTION_LABELS[
                                        entry.administrative_action
                                      ]
                                    }`}
                                </span>
                                <span className="text-[11px] text-[#6B7C70]">
                                  {formatDateTime(entry.created_at)}
                                </span>
                              </div>
                              <p className="mt-1 text-[#43614E]">{entry.note}</p>
                              <p className="mt-0.5 font-mono text-[11px] text-[#6B7C70]">
                                Actor: {entry.admin_id}
                              </p>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </main>
  );
}
