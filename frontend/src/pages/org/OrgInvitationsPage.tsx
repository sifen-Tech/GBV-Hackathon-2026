import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Link2,
  Mail,
  RefreshCw,
  RotateCcw,
  Shield,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import {
  fetchOrgInvitationSummary,
  generateOrgInviteLink,
  resendOrgPendingInvitations,
  resendSingleOrgInvitation,
  resetAllOrgAccess,
  revokeAllOrgInvitations,
  revokeSingleOrgInvitation,
  sendOrgEmailInvitations,
  uploadOrgEmployeeIds,
  type OrgInvitationSummaryResponse,
} from "../../api/organizationApi";

export default function OrgInvitationsPage() {
  const { t } = useTranslation();

  const [tab, setTab] = useState<"email" | "employee_id" | "link">("email");
  const [summary, setSummary] = useState<OrgInvitationSummaryResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  const [emailsInput, setEmailsInput] = useState("");
  const [employeeIdsInput, setEmployeeIdsInput] = useState("");
  const [linkMaxUses, setLinkMaxUses] = useState("25");
  const [generatedLink, setGeneratedLink] = useState<{
    invite_code: string;
    invite_url: string;
    max_uses: number;
    expires_at: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetchOrgInvitationSummary();
      setSummary(res);
    } catch {
      setErrorMsg(t("org.errors.loadInvitations"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSendEmails = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    const emails = emailsInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (emails.length === 0) {
      setErrorMsg(t("org.invitations.errors.noEmails"));
      return;
    }
    setSubmitting(true);
    try {
      const res = await sendOrgEmailInvitations(emails);
      setEmailsInput("");
      setStatusMsg(
        t("org.invitations.emailCreatedSuccess", {
          count: res.created_count,
        }),
      );
      await load();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setErrorMsg(err.response?.data?.message || t("org.errors.generic"));
      } else {
        setErrorMsg(t("org.errors.generic"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadIds = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    const ids = employeeIdsInput
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length === 0) {
      setErrorMsg(t("org.invitations.errors.noEmployeeIds"));
      return;
    }
    setSubmitting(true);
    try {
      const res = await uploadOrgEmployeeIds(ids);
      setEmployeeIdsInput("");
      setStatusMsg(
        t("org.invitations.idsCreatedSuccess", {
          count: res.created_count,
          code: res.org_code,
        }),
      );
      await load();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setErrorMsg(err.response?.data?.message || t("org.errors.generic"));
      } else {
        setErrorMsg(t("org.errors.generic"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    const maxUses = Number(linkMaxUses);
    if (!Number.isInteger(maxUses) || maxUses < 1) {
      setErrorMsg(t("org.invitations.errors.invalidMaxUses"));
      return;
    }
    setSubmitting(true);
    try {
      const res = await generateOrgInviteLink(maxUses);
      setGeneratedLink(res);
      setStatusMsg(t("org.invitations.linkCreatedSuccess"));
      await load();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setErrorMsg(err.response?.data?.message || t("org.errors.generic"));
      } else {
        setErrorMsg(t("org.errors.generic"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setSubmitting(true);
    try {
      const res = await resendOrgPendingInvitations();
      setStatusMsg(res.message);
    } catch {
      setErrorMsg(t("org.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeAll = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setSubmitting(true);
    try {
      await revokeAllOrgInvitations();
      setStatusMsg(t("org.invitations.revokedSuccess"));
      await load();
    } catch {
      setErrorMsg(t("org.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAccess = async () => {
    setErrorMsg("");
    setStatusMsg("");
    setSubmitting(true);
    try {
      await resetAllOrgAccess();
      setConfirmResetOpen(false);
      setStatusMsg(t("org.invitations.resetAccessSuccess"));
      await load();
    } catch {
      setErrorMsg(t("org.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-sm text-[#5B6F62] sm:px-8">
        {t("common.loading")}
      </div>
    );
  }

  const emailVerified = Boolean(summary?.email_verified);
  const orgApproved = (summary?.approval_status ?? "approved") === "approved";
  const subActive = summary?.subscription_status === "active";
  const canInvite = emailVerified && orgApproved && subActive;

  const handleResendSingle = async (ref: string) => {
    setErrorMsg("");
    setStatusMsg("");
    setSubmitting(true);
    try {
      const res = await resendSingleOrgInvitation(ref);
      setStatusMsg(res.message);
      await load();
    } catch {
      setErrorMsg(t("org.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeSingle = async (ref: string) => {
    setErrorMsg("");
    setStatusMsg("");
    setSubmitting(true);
    try {
      const res = await revokeSingleOrgInvitation(ref);
      setStatusMsg(res.message);
      await load();
    } catch {
      setErrorMsg(t("org.errors.generic"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-8">
      <header>
        <h1 className="text-2xl font-bold text-[#173B28]">
          {t("org.invitations.title")}
        </h1>
        <p className="mt-1 text-sm text-[#5B6F62]">
          {t("org.invitations.subtitle")}
        </p>
      </header>

      {!orgApproved && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          Your organization must be approved by a SafePath administrator before inviting employees.
        </div>
      )}

      {orgApproved && !emailVerified && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          {t("org.invitations.verifyEmailFirst")}
        </div>
      )}

      {orgApproved && emailVerified && !subActive && (
        <div className="rounded-2xl border border-[#2F8F4E]/25 bg-[#E7F1E3]/70 p-4 text-xs text-[#173B28]">
          {t("org.invitations.activationPendingNote")}
        </div>
      )}

      {/* Privacy & no-status explanation */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#DCE9D8] bg-white p-4 shadow-sm">
        <Shield size={18} className="mt-0.5 shrink-0 text-[#176B3A]" />
        <div className="text-xs leading-5 text-[#365844]">
          <p className="font-semibold text-[#173B28]">
            {t("org.invitations.privacyTradeoffTitle")}
          </p>
          <p className="mt-1">{summary?.privacy_tradeoff_note || t("org.invitations.privacyTradeoffBody")}</p>
          <div className="mt-3 flex flex-wrap gap-3 font-mono text-[11px] text-[#176B3A]">
            <span>
              {t("org.invitations.orgCodeLabel")}:{" "}
              <strong>{summary?.org_code}</strong>
            </span>
            <span>
              Employees / Seats:{" "}
              <strong>
                {summary?.seats_used ?? 0} / {summary?.seats_purchased ?? 0}
              </strong>
            </span>
            <span>
              Total Sent: <strong>{summary?.invitations_sent_total ?? 0}</strong>
            </span>
            <span>
              Pending: <strong>{summary?.pending_count ?? 0}</strong>
            </span>
            <span>
              Redeemed: <strong>{summary?.redeemed_count ?? 0}</strong>
            </span>
            <span>
              Revoked: <strong>{summary?.revoked_count ?? 0}</strong>
            </span>
            <span>
              Expired: <strong>{summary?.expired_count ?? 0}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Invite method tabs */}
      <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
        <div className="grid grid-cols-1 gap-2 rounded-xl bg-[#FAFBF7] p-1 sm:grid-cols-3">
          {(
            [
              { id: "email", icon: Mail, label: "org.invitations.tabs.email" },
              {
                id: "employee_id",
                icon: Users,
                label: "org.invitations.tabs.employeeId",
              },
              { id: "link", icon: Link2, label: "org.invitations.tabs.link" },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition ${
                  tab === item.id
                    ? "bg-[#2F8F4E] text-white shadow-sm"
                    : "text-[#5B6F62] hover:bg-[#E7F1E3]"
                }`}
              >
                <Icon size={15} />
                {t(item.label)}
              </button>
            );
          })}
        </div>

        {tab === "email" && (
          <form onSubmit={handleSendEmails} className="mt-5 space-y-4">
            <p className="text-xs leading-5 text-[#5B6F62]">
              {t("org.invitations.neutralEmailNotice")}
            </p>
            <textarea
              rows={4}
              disabled={!canInvite}
              value={emailsInput}
              onChange={(e) => setEmailsInput(e.target.value)}
              placeholder={t("org.invitations.emailPlaceholder")}
              className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] p-3 text-sm outline-none focus:border-[#2F8F4E] disabled:opacity-60"
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={!canInvite || submitting}
                className="rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-50"
              >
                {t("org.invitations.sendEmailsButton")}
              </button>
              <button
                type="button"
                disabled={!canInvite || submitting}
                onClick={handleResend}
                className="inline-flex items-center gap-2 rounded-xl border border-[#BFD5C2] bg-white px-4 py-2.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] disabled:opacity-50"
              >
                <RefreshCw size={14} />
                {t("org.invitations.resendPendingButton")}
              </button>
            </div>
          </form>
        )}

        {tab === "employee_id" && (
          <form onSubmit={handleUploadIds} className="mt-5 space-y-4">
            <p className="text-xs leading-5 text-[#5B6F62]">
              {t("org.invitations.employeeIdNotice", {
                code: summary?.org_code || "",
              })}
            </p>
            <textarea
              rows={4}
              disabled={!canInvite}
              value={employeeIdsInput}
              onChange={(e) => setEmployeeIdsInput(e.target.value)}
              placeholder={t("org.invitations.employeeIdPlaceholder")}
              className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] p-3 text-sm font-mono outline-none focus:border-[#2F8F4E] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!canInvite || submitting}
              className="rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-50"
            >
              {t("org.invitations.uploadIdsButton")}
            </button>
          </form>
        )}

        {tab === "link" && (
          <form onSubmit={handleCreateLink} className="mt-5 space-y-4">
            <p className="text-xs leading-5 text-[#5B6F62]">
              {t("org.invitations.linkNotice")}
            </p>
            <div className="max-w-xs">
              <label htmlFor="link-max-uses" className="mb-1 block text-xs font-semibold">
                {t("org.invitations.maxUsesLabel")}
              </label>
              <input
                id="link-max-uses"
                type="number"
                min={1}
                max={summary?.seats_purchased || 1000}
                disabled={!canInvite}
                value={linkMaxUses}
                onChange={(e) => setLinkMaxUses(e.target.value)}
                className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm outline-none focus:border-[#2F8F4E]"
              />
            </div>
            <button
              type="submit"
              disabled={!canInvite || submitting}
              className="rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-50"
            >
              {t("org.invitations.generateLinkButton")}
            </button>

            {generatedLink && (
              <div className="mt-4 rounded-xl border border-[#2F8F4E]/30 bg-[#E7F1E3] p-4">
                <p className="text-xs font-bold text-[#176B3A]">
                  {t("org.invitations.copyLinkNow")}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    readOnly
                    value={generatedLink.invite_url}
                    className="flex-1 rounded-lg bg-white px-3 py-2 font-mono text-xs text-[#173B28]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedLink.invite_url);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="rounded-lg bg-white p-2 text-[#176B3A] shadow-sm"
                  >
                    {copiedLink ? <Check size={16} /> : <Copy size={16} />}
                  </button>
                </div>
                <p className="mt-2 font-mono text-[11px] text-[#365844]">
                  {t("org.invitations.codeLabel")}: {generatedLink.invite_code}
                </p>
              </div>
            )}
          </form>
        )}

        {statusMsg && (
          <div className="mt-4 rounded-xl bg-[#E7F1E3] px-4 py-2.5 text-xs font-medium text-[#176B3A]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Anonymized Invitation Status Table */}
      {summary?.invitations && summary.invitations.length > 0 && (
        <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-bold text-[#173B28]">
            Invitation Status (Privacy-Protected)
          </h2>
          <p className="mt-1 text-xs text-[#5B6F62]">
            Shows opaque invitation references and status counts without revealing employee identities or account choices.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5ECE2] text-[#55705D]">
                  <th className="py-2 pr-4">Reference</th>
                  <th className="py-2 pr-4">Method</th>
                  <th className="py-2 pr-4">Usage</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Expires</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4EB]">
                {summary.invitations.map((inv) => (
                  <tr key={inv.ref}>
                    <td className="py-2.5 pr-4 font-mono">{inv.ref}</td>
                    <td className="py-2.5 pr-4 capitalize">{inv.method.replace("_", " ")}</td>
                    <td className="py-2.5 pr-4">
                      {inv.uses_count} / {inv.max_uses}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          inv.status === "redeemed"
                            ? "bg-[#E7F1E3] text-[#176B3A]"
                            : inv.status === "pending"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-red-50 text-red-700"
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-[#5B6F62]">
                      {new Date(inv.expires_at).toLocaleDateString()}
                    </td>
                    <td className="py-2.5">
                      {inv.status === "pending" ? (
                        <div className="flex flex-wrap gap-1.5">
                          {inv.method === "email" && (
                            <button
                              type="button"
                              disabled={submitting || !canInvite}
                              onClick={() => void handleResendSingle(inv.ref)}
                              className="rounded-lg border border-[#BFD5C2] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#176B3A] hover:bg-[#E7F1E3] disabled:opacity-50"
                            >
                              Resend
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleRevokeSingle(inv.ref)}
                            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                          >
                            Revoke
                          </button>
                        </div>
                      ) : (
                        <span className="text-[#8A9A90]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Revocation & Reset Access */}
      <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-[#173B28]">
          {t("org.invitations.revocationTitle")}
        </h2>
        <p className="mt-1 text-xs leading-5 text-[#5B6F62]">
          {t("org.invitations.revocationDescription")}
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={handleRevokeAll}
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
          >
            {t("org.invitations.revokeAllButton")}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-50"
          >
            <RotateCcw size={14} />
            {t("org.invitations.resetAccessButton")}
          </button>
        </div>

        {confirmResetOpen && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-700" />
              <div>
                <p className="text-xs font-bold text-red-900">
                  {t("org.invitations.resetAccessConfirmTitle")}
                </p>
                <p className="mt-1 text-xs leading-5 text-red-800">
                  {t("org.invitations.resetAccessConfirmBody")}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={handleResetAccess}
                    disabled={submitting}
                    className="rounded-lg bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
                  >
                    {t("org.invitations.confirmResetButton")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="rounded-lg border border-[#DCE8D9] bg-white px-3.5 py-2 text-xs font-semibold text-[#173B28]"
                  >
                    {t("common.cancel")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
