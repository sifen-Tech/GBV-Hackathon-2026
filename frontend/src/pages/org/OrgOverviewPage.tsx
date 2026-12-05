import { useEffect, useState } from "react";
import {
  CheckCircle2,
  CreditCard,
  Lock,
  MailCheck,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import {
  fetchOrgOverview,
  resendOrganizationEmailCode,
  verifyOrganizationEmailCode,
  type OrganizationOverviewResponse,
} from "../../api/organizationApi";

export default function OrgOverviewPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [data, setData] = useState<OrganizationOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [otp, setOtp] = useState("");
  const [verifyMsg, setVerifyMsg] = useState("");
  const [verifying, setVerifying] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetchOrgOverview();
      setData(res);
    } catch {
      setError(t("org.errors.loadOverview"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyMsg("");
    setError("");
    setVerifying(true);
    try {
      await verifyOrganizationEmailCode(otp.trim());
      setOtp("");
      setVerifyMsg(t("org.register.verifySuccess"));
      await load();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("auth.verify.invalidCode"));
      } else {
        setError(t("auth.verify.invalidCode"));
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async () => {
    setVerifyMsg("");
    setError("");
    try {
      await resendOrganizationEmailCode();
      setVerifyMsg(t("auth.verify.codeSent"));
    } catch {
      setError(t("auth.verify.sendFailed"));
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#5B6F62] sm:px-8">
        {t("common.loading")}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-red-600 sm:px-8">
        {error || t("org.errors.loadOverview")}
      </div>
    );
  }

  const { organization, subscription, seat_summary, dedicated_support_contact } = data;
  const subStatus = subscription?.status || "pending_payment";
  const displayStatus =
    organization.display_status ||
    (organization.approval_status === "pending_approval"
      ? "Pending Approval"
      : organization.approval_status === "rejected"
        ? "Rejected"
        : organization.approval_status === "info_requested"
          ? "Additional Info Requested"
          : subStatus === "expired"
            ? "Subscription Expired"
            : organization.active
              ? "Approved"
              : "Suspended");

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-8">
      <header className="rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
              {organization.org_id}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#173B28]">
              {organization.name}
            </h1>
            <p className="mt-1 text-sm text-[#5B6F62]">
              {t(`org.types.${organization.type}`)} ·{" "}
              {organization.address || organization.city}, {organization.country}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                displayStatus === "Approved"
                  ? "bg-[#E7F1E3] text-[#176B3A]"
                  : displayStatus === "Rejected" || displayStatus === "Suspended"
                    ? "bg-red-50 text-red-700"
                    : "bg-amber-50 text-amber-800"
              }`}
            >
              {displayStatus === "Approved" ? (
                <CheckCircle2 size={14} />
              ) : (
                <ShieldAlert size={14} />
              )}
              {displayStatus}
            </span>
            <span
              className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                subStatus === "active"
                  ? "bg-[#E7F1E3] text-[#176B3A]"
                  : subStatus === "suspended"
                    ? "bg-red-50 text-red-700"
                    : "bg-amber-50 text-amber-800"
              }`}
            >
              {t(`org.subscriptionStates.${subStatus}`)}
            </span>
          </div>
        </div>
      </header>

      {displayStatus !== "Approved" && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/75 p-5 text-xs leading-5 text-amber-950">
          <p className="font-bold">Organization Verification Status: {displayStatus}</p>
          <p className="mt-1">
            {displayStatus === "Pending Approval" &&
              "Your organization registration is awaiting administrator review. Once approved, you can activate your subscription and begin inviting employees."}
            {displayStatus === "Additional Info Requested" &&
              `Administrator requested additional information: ${organization.approval_note || "Please update your organization settings."}`}
            {displayStatus === "Rejected" &&
              `Application rejected: ${organization.approval_note || "Contact SafePath support for details."}`}
            {displayStatus === "Suspended" &&
              "Your organization account is currently suspended."}
            {displayStatus === "Subscription Expired" &&
              "Your subscription period has expired. Please renew your plan in Billing."}
          </p>
        </section>
      )}

      {!organization.email_verified && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5">
          <div className="flex items-start gap-3">
            <MailCheck size={20} className="mt-0.5 shrink-0 text-amber-700" />
            <div className="flex-1">
              <h2 className="text-sm font-bold text-[#173B28]">
                {t("org.overview.verifyEmailBannerTitle")}
              </h2>
              <p className="mt-1 text-xs leading-5 text-[#5B6F62]">
                {t("org.overview.verifyEmailBannerBody")}
              </p>
              <form onSubmit={handleVerify} className="mt-3 flex flex-wrap gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder={t("auth.verify.codePlaceholder")}
                  className="w-40 rounded-xl border border-[#2F8F4E]/30 bg-white px-3 py-2 text-sm font-mono outline-none focus:border-[#2F8F4E]"
                />
                <button
                  type="submit"
                  disabled={verifying || otp.length !== 6}
                  className="rounded-xl bg-[#2F8F4E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#176B3A] disabled:opacity-50"
                >
                  {t("auth.verify.verifyButton")}
                </button>
                <button
                  type="button"
                  onClick={handleResend}
                  className="rounded-xl border border-[#BFD5C2] bg-white px-4 py-2 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                >
                  {t("org.register.resendCode")}
                </button>
              </form>
              {verifyMsg && (
                <p className="mt-2 text-xs font-semibold text-[#176B3A]">{verifyMsg}</p>
              )}
              {error && (
                <p className="mt-2 text-xs font-semibold text-red-600">{error}</p>
              )}
            </div>
          </div>
        </section>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#55705D]">
              {t("org.overview.currentPlan")}
            </p>
            <CreditCard size={18} className="text-[#2F8F4E]" />
          </div>
          <p className="mt-3 text-2xl font-bold text-[#173B28]">
            {subscription?.plan_name || "Basic"}
          </p>
          <p className="mt-1 text-xs text-[#5B6F62]">
            {t(`org.subscriptionStates.${subStatus}`)}
          </p>
          <button
            type="button"
            onClick={() => navigate("/org/dashboard/billing")}
            className="mt-4 text-xs font-semibold text-[#176B3A] hover:underline"
          >
            {t("org.overview.manageBilling")} →
          </button>
        </article>

        <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#55705D]">
              {t("org.overview.seatsPurchased")}
            </p>
            <Users size={18} className="text-[#2F8F4E]" />
          </div>
          <p className="mt-3 text-2xl font-bold text-[#173B28]">
            {seat_summary.seats_used ?? 0} / {seat_summary.seats_purchased}
          </p>
          <p className="mt-1 text-xs text-[#5B6F62]">
            {t("org.overview.accountsActivatedLabel")}:{" "}
            <span className="font-semibold text-[#173B28]">
              {seat_summary.accounts_activated.display}
            </span>
          </p>
          <p className="mt-1 text-[11px] text-[#718575]">
            {t("org.overview.batchCadenceNote", {
              cadence: t(`org.cadence.${seat_summary.refresh_cadence}`),
            })}
          </p>
        </article>

        <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#55705D]">
              {t("org.overview.privacyGuarantee")}
            </p>
            <Lock size={18} className="text-[#2F8F4E]" />
          </div>
          <p className="mt-3 text-xs leading-5 text-[#365844]">
            {t("org.register.privacyCommitmentStatement")}
          </p>
        </article>
      </section>

      {dedicated_support_contact.available && (
        <section className="rounded-2xl border border-[#2F8F4E]/30 bg-[#E7F1E3]/70 p-5">
          <h2 className="text-sm font-bold text-[#176B3A]">
            {t("org.overview.dedicatedSupportTitle")}
          </h2>
          <p className="mt-1 text-xs text-[#365844]">
            {t("org.overview.dedicatedSupportBody", {
              email: dedicated_support_contact.contact_email,
            })}
          </p>
        </section>
      )}
    </div>
  );
}
