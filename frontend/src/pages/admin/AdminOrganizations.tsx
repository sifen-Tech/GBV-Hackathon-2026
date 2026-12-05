import { useEffect, useState } from "react";
import {
  Building2,
  Check,
  MessageSquareMore,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  adminApproveOrg,
  adminFetchOrganizations,
  adminReactivateOrg,
  adminRejectOrg,
  adminRequestOrgInfo,
  adminSuspendOrg,
  adminTriggerOrgAggregateJob,
  type AdminOrganizationSummary,
} from "../../api/organizationApi";

export default function AdminOrganizations() {
  const { t } = useTranslation();

  const [orgs, setOrgs] = useState<AdminOrganizationSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [jobBusy, setJobBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const list = await adminFetchOrganizations();
      setOrgs(list);
    } catch {
      setError(t("org.admin.errors.loadOrgs"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleApprove = async (orgId: string) => {
    setBusyId(orgId);
    setMessage("");
    setError("");
    try {
      const res = await adminApproveOrg(orgId);
      setMessage(res.message);
      await load();
    } catch {
      setError(t("org.errors.generic"));
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (orgId: string) => {
    const reason =
      window.prompt("Enter reason for rejecting this organization:") || "";
    if (!reason.trim()) return;
    setBusyId(orgId);
    setMessage("");
    setError("");
    try {
      const res = await adminRejectOrg(orgId, reason.trim());
      setMessage(res.message);
      await load();
    } catch {
      setError(t("org.errors.generic"));
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestInfo = async (orgId: string) => {
    const msg =
      window.prompt("What additional information should the organization provide?") ||
      "";
    if (!msg.trim()) return;
    setBusyId(orgId);
    setMessage("");
    setError("");
    try {
      const res = await adminRequestOrgInfo(orgId, msg.trim());
      setMessage(res.message);
      await load();
    } catch {
      setError(t("org.errors.generic"));
    } finally {
      setBusyId(null);
    }
  };

  const handleSuspend = async (orgId: string) => {
    setBusyId(orgId);
    setMessage("");
    setError("");
    try {
      const res = await adminSuspendOrg(orgId);
      setMessage(res.message);
      await load();
    } catch {
      setError(t("org.errors.generic"));
    } finally {
      setBusyId(null);
    }
  };

  const handleReactivate = async (orgId: string) => {
    setBusyId(orgId);
    setMessage("");
    setError("");
    try {
      const res = await adminReactivateOrg(orgId);
      setMessage(res.message);
      await load();
    } catch {
      setError(t("org.errors.generic"));
    } finally {
      setBusyId(null);
    }
  };

  const handleRunBatchJob = async () => {
    setJobBusy(true);
    setMessage("");
    setError("");
    try {
      const res = await adminTriggerOrgAggregateJob();
      setMessage(
        `${res.message} (${res.result.period_label}, ${res.result.organizations_processed} orgs)`,
      );
    } catch {
      setError(t("org.errors.generic"));
    } finally {
      setJobBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#FAFBF7] px-4 py-7 text-[#173B28] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-4 rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
              {t("admin.brand.administration")}
            </p>
            <h1 className="mt-1 text-2xl font-bold">{t("org.admin.orgsTitle")}</h1>
            <p className="mt-1 text-sm text-[#5B6F62]">
              {t("org.admin.orgsSubtitle")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRunBatchJob}
              disabled={jobBusy}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2F8F4E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#176B3A] disabled:opacity-50"
            >
              <Play size={14} />
              {jobBusy ? t("common.loading") : t("org.admin.runAggregateJob")}
            </button>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#BFD5C2] bg-white px-4 py-2.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
            >
              <RefreshCw size={14} />
              {t("admin.dashboard.refresh")}
            </button>
          </div>
        </header>

        {message && (
          <div className="rounded-xl bg-[#E7F1E3] px-4 py-2.5 text-xs font-medium text-[#176B3A]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {[
            { id: "all", label: "All Organizations" },
            { id: "pending_approval", label: "Pending Approval" },
            { id: "approved", label: "Approved" },
            { id: "info_requested", label: "Info Requested" },
            { id: "rejected", label: "Rejected" },
            { id: "suspended", label: "Suspended" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                statusFilter === f.id
                  ? "bg-[#176B3A] text-white"
                  : "border border-[#DCE9D8] bg-white text-[#5B6F62] hover:bg-[#E7F1E3]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-sm text-[#5B6F62]">{t("common.loading")}</div>
        ) : orgs.filter((o) =>
            statusFilter === "all"
              ? true
              : (o.approval_status || (o.active ? "approved" : "suspended")) ===
                statusFilter,
          ).length === 0 ? (
          <div className="rounded-2xl border border-[#DCE9D8] bg-white p-8 text-center text-sm text-[#5B6F62]">
            {t("org.admin.noOrgs")}
          </div>
        ) : (
          <div className="grid gap-4">
            {orgs
              .filter((o) =>
                statusFilter === "all"
                  ? true
                  : (o.approval_status || (o.active ? "approved" : "suspended")) ===
                    statusFilter,
              )
              .map((org) => {
                const approval =
                  org.approval_status || (org.active ? "approved" : "suspended");
                const displayStatus =
                  org.display_status ||
                  (approval === "pending_approval"
                    ? "Pending Approval"
                    : approval === "rejected"
                      ? "Rejected"
                      : approval === "info_requested"
                        ? "Additional Info Requested"
                        : org.active
                          ? "Approved"
                          : "Suspended");
                return (
              <article
                key={org.org_id}
                className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 size={17} className="text-[#2F8F4E]" />
                      <h2 className="text-base font-bold">{org.name}</h2>
                      <span className="rounded-full bg-[#FAFBF7] px-2.5 py-0.5 font-mono text-xs text-[#55705D]">
                        {org.org_id}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          displayStatus === "Approved"
                            ? "bg-[#E7F1E3] text-[#176B3A]"
                            : displayStatus === "Pending Approval" ||
                                displayStatus === "Additional Info Requested" ||
                                displayStatus === "Subscription Expired"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-red-50 text-red-700"
                        }`}
                      >
                        {displayStatus}
                      </span>
                    </div>
                    <p className="text-xs text-[#5B6F62]">
                      {t(`org.types.${org.type}`)} · {org.address || org.city},{" "}
                      {org.country} · {t("org.fields.approximateEmployees")}:{" "}
                      {org.approximate_employees}
                      {org.website ? ` · ${org.website}` : ""}
                    </p>
                    <p className="text-xs text-[#5B6F62]">
                      {org.contact_person}
                      {org.contact_position ? ` (${org.contact_position})` : ""} ·{" "}
                      {org.contact_email} · {org.phone} ·{" "}
                      {org.email_verified
                        ? t("auth.verify.verifiedBadge")
                        : t("org.admin.emailUnverified")}
                    </p>
                    {org.description && (
                      <p className="text-xs text-[#6B7F72]">{org.description}</p>
                    )}
                    {org.approval_note && (
                      <p className="text-xs text-amber-800">
                        Admin note: {org.approval_note}
                      </p>
                    )}
                    {org.subscription && (
                      <p className="text-xs font-medium text-[#176B3A]">
                        {t("org.overview.currentPlan")}: {org.subscription.plan_name}{" "}
                        ({org.subscription.pricing_model === "per_employee" ? "Per Employee" : "Fixed"}) ·{" "}
                        {t(`org.subscriptionStates.${org.subscription.status}`)} ·{" "}
                        Seats: {org.subscription.seats_used ?? 0} /{" "}
                        {org.subscription.seats_purchased}
                      </p>
                    )}
                    {org.invitations_summary && (
                      <p className="text-[11px] text-[#5B6F62]">
                        Invitations — Total: {org.invitations_summary.total} · Pending:{" "}
                        {org.invitations_summary.pending} · Redeemed:{" "}
                        {org.invitations_summary.redeemed} · Revoked:{" "}
                        {org.invitations_summary.revoked} · Expired:{" "}
                        {org.invitations_summary.expired}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(approval === "pending_approval" ||
                      approval === "info_requested") && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === org.org_id}
                          onClick={() => void handleApprove(org.org_id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#2F8F4E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#176B3A] disabled:opacity-50"
                        >
                          <Check size={14} />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === org.org_id}
                          onClick={() => void handleRequestInfo(org.org_id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                        >
                          <MessageSquareMore size={14} />
                          Request Info
                        </button>
                        <button
                          type="button"
                          disabled={busyId === org.org_id}
                          onClick={() => void handleReject(org.org_id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                        >
                          <X size={14} />
                          Reject
                        </button>
                      </>
                    )}
                    {approval === "approved" && org.active ? (
                      <button
                        type="button"
                        disabled={busyId === org.org_id}
                        onClick={() => handleSuspend(org.org_id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
                      >
                        <ShieldAlert size={14} />
                        {t("org.admin.suspendButton")}
                      </button>
                    ) : approval !== "pending_approval" &&
                      approval !== "info_requested" ? (
                      <button
                        type="button"
                        disabled={busyId === org.org_id}
                        onClick={() => handleReactivate(org.org_id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F8F4E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#176B3A] disabled:opacity-50"
                      >
                        <ShieldCheck size={14} />
                        {t("org.admin.reactivateButton")}
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
                );
              })}
          </div>
        )}
      </div>
    </main>
  );
}
