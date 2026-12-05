import { useEffect, useState } from "react";
import { Check, CreditCard, Landmark, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import axios from "axios";
import {
  fetchOrgOverview,
  fetchOrgPayments,
  fetchPublicPlans,
  selectOrgPlan,
  submitOrgPayment,
  type OrganizationInvoiceItem,
  type OrganizationPaymentItem,
  type OrganizationProfile,
  type OrganizationSubscription,
  type PlanItem,
} from "../../api/organizationApi";

export default function OrgBillingPage() {
  const { t } = useTranslation();

  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [organization, setOrganization] =
    useState<OrganizationProfile | null>(null);
  const [subscription, setSubscription] =
    useState<OrganizationSubscription | null>(null);
  const [payments, setPayments] = useState<OrganizationPaymentItem[]>([]);
  const [invoices, setInvoices] = useState<OrganizationInvoiceItem[]>([]);
  const [bankInfo, setBankInfo] = useState<{
    bank_name: string;
    account_name: string;
    account_number: string;
  } | null>(null);

  const [selectedPlan, setSelectedPlan] = useState("basic");
  const [provider, setProvider] = useState<"manual_bank_transfer" | "gateway_stub">(
    "manual_bank_transfer",
  );
  const [txRef, setTxRef] = useState("");
  const [notes, setNotes] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const [planList, overview, payData] = await Promise.all([
        fetchPublicPlans(),
        fetchOrgOverview(),
        fetchOrgPayments(),
      ]);
      setPlans(planList);
      setOrganization(overview.organization);
      setSubscription(overview.subscription);
      if (overview.subscription?.plan_code) {
        setSelectedPlan(overview.subscription.plan_code);
      }
      setPayments(payData.payments);
      setInvoices(payData.invoices || []);
      setBankInfo(payData.bank_instructions);
    } catch {
      setError(t("org.errors.loadBilling"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handlePlanChange = async (code: string) => {
    setSelectedPlan(code);
    setMessage("");
    setError("");
    try {
      const res = await selectOrgPlan(code);
      setSubscription(res.subscription);
      setMessage(t("org.billing.planSelected"));
    } catch {
      setError(t("org.errors.generic"));
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setError("");

    if (provider === "manual_bank_transfer" && !txRef.trim()) {
      setError(t("org.billing.errors.txRefRequired"));
      return;
    }
    if (provider === "manual_bank_transfer" && !proofFile) {
      setError(t("org.billing.errors.proofRequired"));
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitOrgPayment({
        plan_code: selectedPlan,
        provider,
        transaction_reference: txRef.trim() || `STUB-${Date.now()}`,
        notes: notes.trim() || undefined,
        idempotency_key: idempotencyKey,
        proofFile,
      });
      setMessage(res.message);
      setTxRef("");
      setNotes("");
      setProofFile(null);
      setIdempotencyKey(crypto.randomUUID());
      await load();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(err.response?.data?.message || t("org.errors.generic"));
      } else {
        setError(t("org.errors.generic"));
      }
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

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-7 sm:px-8">
      <header>
        <h1 className="text-2xl font-bold text-[#173B28]">
          {t("org.billing.title")}
        </h1>
        <p className="mt-1 text-sm text-[#5B6F62]">
          {t("org.billing.subtitle")}
        </p>
      </header>

      {/* Current Subscription Summary */}
      {subscription && (
        <section className="grid gap-4 rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#55705D]">
              Current Plan
            </p>
            <p className="mt-1 text-base font-bold text-[#173B28]">
              {subscription.plan_name}{" "}
              <span className="text-xs font-normal text-[#5B6F62]">
                ({subscription.pricing_model === "per_employee" ? "Per Employee" : "Fixed"})
              </span>
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#55705D]">
              Subscription Amount
            </p>
            <p className="mt-1 font-mono text-base font-bold text-[#176B3A]">
              {subscription.computed_amount !== null && subscription.computed_amount !== undefined
                ? `${subscription.computed_amount} ${subscription.currency || "ETB"}`
                : "Configured by Admin"}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#55705D]">
              Payment &amp; Dates
            </p>
            <p className="mt-1 text-xs font-semibold text-[#173B28]">
              {t(`org.subscriptionStates.${subscription.status}`)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#5B6F62]">
              {subscription.current_period_start
                ? `Start: ${new Date(subscription.current_period_start).toLocaleDateString()}`
                : "Not started"}{" "}
              {subscription.current_period_end
                ? `· Renewal: ${new Date(subscription.current_period_end).toLocaleDateString()}`
                : ""}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#55705D]">
              Employee Usage
            </p>
            <p className="mt-1 text-base font-bold text-[#173B28]">
              {subscription.seats_used ?? 0} / {subscription.seats_purchased} seats
            </p>
          </div>
        </section>
      )}

      {organization && organization.approval_status !== "approved" && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          Your organization status is{" "}
          <strong>{organization.display_status || organization.approval_status}</strong>.
          Administrator approval is required before submitting payment to activate your subscription.
        </div>
      )}

      {/* Plans */}
      <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-[#173B28]">
          {t("org.billing.plansHeading")}
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {plans.map((p) => {
            const isCurrent = subscription?.plan_code === p.code;
            const isSelected = selectedPlan === p.code;
            return (
              <div
                key={p.code}
                className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                  isSelected
                    ? "border-[#2F8F4E] bg-[#E7F1E3]/60"
                    : "border-[#DCE8D9] bg-[#FAFBF7]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-bold text-[#173B28]">{p.name}</h3>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#2F8F4E] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                        <Check size={11} />
                        {t("org.billing.current")}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 font-mono text-base font-bold text-[#176B3A]">
                    {p.price_display}
                  </p>
                  <p className="mt-1 text-xs text-[#5B6F62]">
                    {t("org.plans.upToSeats", { count: p.seat_limit })} ·{" "}
                    {t(`org.plans.periods.${p.billing_period}`)}
                  </p>
                  <ul className="mt-3 space-y-1 text-xs text-[#365844]">
                    {p.entitlements.map((ent) => (
                      <li key={ent}>• {t(`org.entitlements.${ent}`)}</li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => handlePlanChange(p.code)}
                  className={`mt-4 w-full rounded-xl px-4 py-2 text-xs font-semibold transition ${
                    isSelected
                      ? "bg-[#176B3A] text-white"
                      : "border border-[#BFD5C2] bg-white text-[#176B3A] hover:bg-[#E7F1E3]"
                  }`}
                >
                  {isSelected
                    ? t("org.billing.selectedPlan")
                    : t("org.billing.choosePlan")}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Submit Payment */}
      <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-[#173B28]">
          {t("org.billing.submitPaymentTitle")}
        </h2>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setProvider("manual_bank_transfer")}
            className={`flex items-center gap-3 rounded-xl border p-3.5 text-left text-xs ${
              provider === "manual_bank_transfer"
                ? "border-[#2F8F4E] bg-[#E7F1E3]"
                : "border-[#DCE8D9] bg-[#FAFBF7]"
            }`}
          >
            <Landmark size={18} className="shrink-0 text-[#176B3A]" />
            <div>
              <p className="font-bold text-[#173B28]">
                {t("org.billing.manualBankTransfer")}
              </p>
              <p className="text-[#5B6F62]">{t("org.billing.manualBankSubtitle")}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setProvider("gateway_stub")}
            className={`flex items-center gap-3 rounded-xl border p-3.5 text-left text-xs ${
              provider === "gateway_stub"
                ? "border-[#2F8F4E] bg-[#E7F1E3]"
                : "border-[#DCE8D9] bg-[#FAFBF7]"
            }`}
          >
            <CreditCard size={18} className="shrink-0 text-[#176B3A]" />
            <div>
              <p className="font-bold text-[#173B28]">
                Demo Payment Gateway (Simulated)
              </p>
              <p className="text-[#5B6F62]">
                Demo mode only — records a pending demo transaction requiring confirmation
              </p>
            </div>
          </button>
        </div>

        {provider === "manual_bank_transfer" && bankInfo && (
          <div className="mt-4 rounded-xl border border-[#DCE8D9] bg-[#FAFBF7] p-4 text-xs text-[#365844]">
            <p className="font-bold text-[#173B28]">
              {t("org.billing.bankDetailsHeading")}
            </p>
            <p className="mt-1">
              {t("org.billing.bankName")}: <strong>{bankInfo.bank_name}</strong> ·{" "}
              {t("org.billing.accountName")}:{" "}
              <strong>{bankInfo.account_name}</strong> ·{" "}
              {t("org.billing.accountNumber")}:{" "}
              <strong className="font-mono">{bankInfo.account_number}</strong>
            </p>
          </div>
        )}

        {provider === "gateway_stub" && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <strong>DEMO MODE:</strong> No live payment gateway charge is executed. Submitting creates a demo pending record that will only activate after explicit administrator or webhook confirmation.
          </div>
        )}

        <form onSubmit={handleSubmitPayment} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pay-tx-ref" className="mb-1 block text-xs font-semibold">
                {t("org.billing.txReference")}
              </label>
              <input
                id="pay-tx-ref"
                type="text"
                value={txRef}
                onChange={(e) => setTxRef(e.target.value)}
                placeholder="FT2612345678"
                className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm outline-none focus:border-[#2F8F4E]"
              />
            </div>

            {provider === "manual_bank_transfer" && (
              <div>
                <label htmlFor="pay-proof" className="mb-1 block text-xs font-semibold">
                  {t("org.billing.uploadProof")}
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#2F8F4E]/40 bg-[#FAFBF7] px-4 py-2.5 text-xs text-[#176B3A] hover:bg-[#E7F1E3]/50">
                  <Upload size={15} />
                  <span className="truncate">
                    {proofFile ? proofFile.name : t("org.billing.chooseProofFile")}
                  </span>
                  <input
                    id="pay-proof"
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="pay-notes" className="mb-1 block text-xs font-semibold">
              {t("org.billing.notes")} ({t("sessionForm.optional")})
            </label>
            <input
              id="pay-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-[#2F8F4E]/25 bg-[#FAFBF7] px-4 py-2.5 text-sm outline-none focus:border-[#2F8F4E]"
            />
          </div>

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

          <button
            type="submit"
            disabled={
              submitting ||
              (organization !== null && organization.approval_status !== "approved")
            }
            className="rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B3A] disabled:opacity-50"
          >
            {submitting ? t("common.loading") : t("org.billing.submitPaymentButton")}
          </button>
        </form>
      </section>

      {/* Invoices */}
      <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-[#173B28]">Invoices</h2>
        {invoices.length === 0 ? (
          <p className="mt-3 text-xs text-[#5B6F62]">No invoices issued yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5ECE2] text-[#55705D]">
                  <th className="py-2 pr-4">Invoice ID</th>
                  <th className="py-2 pr-4">Plan / Model</th>
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Issued</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4EB]">
                {invoices.map((inv) => (
                  <tr key={inv.invoice_id}>
                    <td className="py-2.5 pr-4 font-mono">{inv.invoice_id}</td>
                    <td className="py-2.5 pr-4">
                      {inv.plan_name} ({inv.pricing_model === "per_employee" ? `${inv.employee_count} employees` : "fixed"})
                    </td>
                    <td className="py-2.5 pr-4">{inv.amount_display}</td>
                    <td className="py-2.5 pr-4">
                      <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 font-semibold text-[#176B3A]">
                        {inv.status}
                        {inv.is_demo ? " [DEMO]" : ""}
                      </span>
                    </td>
                    <td className="py-2.5 text-[#5B6F62]">
                      {new Date(inv.issued_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payment History */}
      <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-bold text-[#173B28]">
          {t("org.billing.paymentHistory")}
        </h2>
        {payments.length === 0 ? (
          <p className="mt-3 text-xs text-[#5B6F62]">{t("org.billing.noPayments")}</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5ECE2] text-[#55705D]">
                  <th className="py-2 pr-4">{t("org.billing.txReference")}</th>
                  <th className="py-2 pr-4">{t("org.billing.plan")}</th>
                  <th className="py-2 pr-4">{t("org.billing.amount")}</th>
                  <th className="py-2 pr-4">{t("org.billing.status")}</th>
                  <th className="py-2">{t("org.billing.date")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF4EB]">
                {payments.map((p) => (
                  <tr key={p.payment_id}>
                    <td className="py-2.5 pr-4 font-mono">{p.transaction_reference}</td>
                    <td className="py-2.5 pr-4 uppercase">{p.plan_code}</td>
                    <td className="py-2.5 pr-4">{p.amount_display}</td>
                    <td className="py-2.5 pr-4">
                      <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 font-semibold text-[#176B3A]">
                        {t(`org.paymentStates.${p.status}`)}
                      </span>
                      {p.rejection_reason && (
                        <p className="mt-1 text-[11px] text-red-600">
                          {p.rejection_reason}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 text-[#5B6F62]">
                      {new Date(p.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
