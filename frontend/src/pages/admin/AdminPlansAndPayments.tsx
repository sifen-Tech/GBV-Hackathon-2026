import { useEffect, useState } from "react";
import { Check, ExternalLink, Plus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  adminApproveOrgPayment,
  adminCreatePlanItem,
  adminFetchAllPlans,
  adminFetchOrgInvoices,
  adminFetchOrgPayments,
  adminFetchPaymentProofSignedUrl,
  adminRejectOrgPayment,
  adminUpdatePlanItem,
  type AdminOrgPaymentItem,
  type OrganizationInvoiceItem,
  type PlanEntitlement,
  type PlanItem,
} from "../../api/organizationApi";

const ALL_ENTITLEMENTS: PlanEntitlement[] = [
  "employee_access",
  "awareness_resources",
  "training",
  "organizational_reports",
  "additional_training",
  "analytics",
  "dedicated_org_support",
];

export default function AdminPlansAndPayments() {
  const { t } = useTranslation();

  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [payments, setPayments] = useState<AdminOrgPaymentItem[]>([]);
  const [invoices, setInvoices] = useState<OrganizationInvoiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Create new plan state
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newPricingModel, setNewPricingModel] = useState<"fixed" | "per_employee">("fixed");
  const [newPrice, setNewPrice] = useState("");
  const [newPeriod, setNewPeriod] = useState<"monthly" | "quarterly" | "annual">("monthly");
  const [newDurationDays, setNewDurationDays] = useState("30");
  const [newSeatLimit, setNewSeatLimit] = useState("100");
  const [newEntitlements, setNewEntitlements] = useState<PlanEntitlement[]>([
    "employee_access",
    "awareness_resources",
  ]);

  // Track inline edits for plans
  const [planEdits, setPlanEdits] = useState<
    Record<
      string,
      {
        name: string;
        pricing_model: "fixed" | "per_employee";
        price_amount: string;
        seat_limit: string;
        duration_days: string;
        billing_period: "monthly" | "quarterly" | "annual";
        entitlements: PlanEntitlement[];
        active: boolean;
      }
    >
  >({});

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [planList, paymentList, invoiceList] = await Promise.all([
        adminFetchAllPlans(),
        adminFetchOrgPayments(),
        adminFetchOrgInvoices().catch(() => []),
      ]);
      setPlans(planList);
      setPayments(paymentList);
      setInvoices(invoiceList);
      const draft: typeof planEdits = {};
      for (const p of planList) {
        draft[p.code] = {
          name: p.name,
          pricing_model: p.pricing_model || "fixed",
          price_amount: p.price_amount !== null ? String(p.price_amount) : "",
          seat_limit: String(p.seat_limit),
          duration_days: p.duration_days ? String(p.duration_days) : "",
          billing_period: p.billing_period,
          entitlements: p.entitlements || [],
          active: p.active,
        };
      }
      setPlanEdits(draft);
    } catch {
      setError(t("org.errors.generic"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSavePlan = async (code: string) => {
    const edit = planEdits[code];
    if (!edit) return;
    setMessage("");
    setError("");
    try {
      await adminUpdatePlanItem(code, {
        name: edit.name.trim(),
        pricing_model: edit.pricing_model,
        price_amount: edit.price_amount.trim()
          ? Number(edit.price_amount)
          : null,
        price_display: edit.price_amount.trim() ? undefined : "SET_PRICE",
        seat_limit: Number(edit.seat_limit),
        duration_days: edit.duration_days.trim()
          ? Number(edit.duration_days)
          : null,
        billing_period: edit.billing_period,
        entitlements: edit.entitlements,
        active: edit.active,
      });
      setMessage(t("org.admin.planSaved"));
      await load();
    } catch {
      setError(t("org.errors.generic"));
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setError("");
    try {
      const res = await adminCreatePlanItem({
        code: newCode.trim().toLowerCase(),
        name: newName.trim(),
        pricing_model: newPricingModel,
        price_amount: newPrice.trim() ? Number(newPrice) : null,
        billing_period: newPeriod,
        duration_days: newDurationDays.trim() ? Number(newDurationDays) : null,
        seat_limit: Number(newSeatLimit) || 50,
        entitlements: newEntitlements,
        active: true,
      });
      setMessage(res.message);
      setNewCode("");
      setNewName("");
      setNewPrice("");
      await load();
    } catch {
      setError("Failed to create subscription plan.");
    }
  };

  const handleViewProof = async (paymentId: string) => {
    setError("");
    try {
      const signedUrl = await adminFetchPaymentProofSignedUrl(paymentId);
      window.open(signedUrl, "_blank", "noopener,noreferrer");
    } catch {
      setError(t("org.admin.errors.openProof"));
    }
  };

  const handleApprove = async (paymentId: string) => {
    setMessage("");
    setError("");
    try {
      const res = await adminApproveOrgPayment(paymentId);
      setMessage(res.message);
      await load();
    } catch {
      setError(t("org.errors.generic"));
    }
  };

  const handleReject = async (paymentId: string) => {
    const reason =
      window.prompt(t("org.admin.rejectReasonPrompt")) ||
      "Payment proof could not be verified.";
    setMessage("");
    setError("");
    try {
      const res = await adminRejectOrgPayment(paymentId, reason);
      setMessage(res.message);
      await load();
    } catch {
      setError(t("org.errors.generic"));
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#5B6F62] sm:px-8">
        {t("common.loading")}
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAFBF7] px-4 py-7 text-[#173B28] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm">
          <h1 className="text-2xl font-bold">{t("org.admin.plansTitle")}</h1>
          <p className="mt-1 text-sm text-[#5B6F62]">
            {t("org.admin.plansSubtitle")}
          </p>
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

        {/* Editable Plans */}
        <section className="grid gap-4 md:grid-cols-3">
          {plans.map((p) => {
            const edit = planEdits[p.code];
            return (
              <div
                key={p.code}
                className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">{p.name}</h2>
                  <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#176B3A]">
                    {p.price_display}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5B6F62]">{p.description}</p>

                {edit && (
                  <div className="mt-4 space-y-3 text-xs">
                    <div>
                      <label className="mb-1 block font-semibold">Plan Name</label>
                      <input
                        type="text"
                        value={edit.name}
                        onChange={(e) =>
                          setPlanEdits((prev) => ({
                            ...prev,
                            [p.code]: { ...edit, name: e.target.value },
                          }))
                        }
                        className="w-full rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">Pricing Model</label>
                      <select
                        value={edit.pricing_model}
                        onChange={(e) =>
                          setPlanEdits((prev) => ({
                            ...prev,
                            [p.code]: {
                              ...edit,
                              pricing_model: e.target.value as "fixed" | "per_employee",
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
                      >
                        <option value="fixed">Fixed Subscription Pricing</option>
                        <option value="per_employee">Per-Employee Pricing</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">
                        {edit.pricing_model === "per_employee"
                          ? "Price per Employee (ETB)"
                          : t("org.admin.priceEtbLabel")}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={edit.price_amount}
                        onChange={(e) =>
                          setPlanEdits((prev) => ({
                            ...prev,
                            [p.code]: { ...edit, price_amount: e.target.value },
                          }))
                        }
                        placeholder="SET_PRICE"
                        className="w-full rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-1 block font-semibold">
                          Employee Limit
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={edit.seat_limit}
                          onChange={(e) =>
                            setPlanEdits((prev) => ({
                              ...prev,
                              [p.code]: { ...edit, seat_limit: e.target.value },
                            }))
                          }
                          className="w-full rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold">
                          Duration (days)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={edit.duration_days}
                          onChange={(e) =>
                            setPlanEdits((prev) => ({
                              ...prev,
                              [p.code]: { ...edit, duration_days: e.target.value },
                            }))
                          }
                          placeholder="Auto"
                          className="w-full rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">
                        {t("org.admin.billingPeriodLabel")}
                      </label>
                      <select
                        value={edit.billing_period}
                        onChange={(e) =>
                          setPlanEdits((prev) => ({
                            ...prev,
                            [p.code]: {
                              ...edit,
                              billing_period: e.target.value as
                                | "monthly"
                                | "quarterly"
                                | "annual",
                            },
                          }))
                        }
                        className="w-full rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
                      >
                        <option value="monthly">{t("org.plans.periods.monthly")}</option>
                        <option value="quarterly">{t("org.plans.periods.quarterly")}</option>
                        <option value="annual">{t("org.plans.periods.annual")}</option>
                      </select>
                    </div>
                    <div>
                      <p className="mb-1 font-semibold">Included Features</p>
                      <div className="grid grid-cols-2 gap-1">
                        {ALL_ENTITLEMENTS.map((ent) => (
                          <label key={ent} className="flex items-center gap-1.5 text-[11px]">
                            <input
                              type="checkbox"
                              checked={edit.entitlements.includes(ent)}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...edit.entitlements, ent]
                                  : edit.entitlements.filter((x) => x !== ent);
                                setPlanEdits((prev) => ({
                                  ...prev,
                                  [p.code]: { ...edit, entitlements: next },
                                }));
                              }}
                              className="accent-[#2F8F4E]"
                            />
                            <span className="truncate">{ent.replace(/_/g, " ")}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <label className="flex items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={edit.active}
                        onChange={(e) =>
                          setPlanEdits((prev) => ({
                            ...prev,
                            [p.code]: { ...edit, active: e.target.checked },
                          }))
                        }
                        className="accent-[#2F8F4E]"
                      />
                      <span>Plan Active</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleSavePlan(p.code)}
                      className="w-full rounded-xl bg-[#2F8F4E] py-2 font-semibold text-white hover:bg-[#176B3A]"
                    >
                      {t("org.settings.saveButton")}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Create New Plan */}
        <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-bold">Create Subscription Plan</h2>
          <form onSubmit={handleCreatePlan} className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
            <input
              type="text"
              required
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Plan code (e.g. enterprise)"
              className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
            />
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Plan name"
              className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
            />
            <select
              value={newPricingModel}
              onChange={(e) => setNewPricingModel(e.target.value as "fixed" | "per_employee")}
              className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
            >
              <option value="fixed">Fixed Subscription Pricing</option>
              <option value="per_employee">Per-Employee Pricing</option>
            </select>
            <input
              type="number"
              min={0}
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="Price (ETB)"
              className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
            />
            <select
              value={newPeriod}
              onChange={(e) => setNewPeriod(e.target.value as "monthly" | "quarterly" | "annual")}
              className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
            >
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="annual">Annual</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={1}
                value={newSeatLimit}
                onChange={(e) => setNewSeatLimit(e.target.value)}
                placeholder="Employee limit"
                className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
              />
              <input
                type="number"
                min={1}
                value={newDurationDays}
                onChange={(e) => setNewDurationDays(e.target.value)}
                placeholder="Duration (days)"
                className="rounded-lg border border-[#DCE8D9] bg-[#FAFBF7] px-3 py-2 outline-none focus:border-[#2F8F4E]"
              />
            </div>
            <div className="sm:col-span-3 flex flex-wrap gap-3">
              {ALL_ENTITLEMENTS.map((ent) => (
                <label key={ent} className="flex items-center gap-1.5 text-[11px]">
                  <input
                    type="checkbox"
                    checked={newEntitlements.includes(ent)}
                    onChange={(e) =>
                      setNewEntitlements((prev) =>
                        e.target.checked
                          ? [...prev, ent]
                          : prev.filter((x) => x !== ent),
                      )
                    }
                    className="accent-[#2F8F4E]"
                  />
                  <span>{ent.replace(/_/g, " ")}</span>
                </label>
              ))}
            </div>
            <button
              type="submit"
              className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-[#176B3A] px-4 py-2 font-semibold text-white hover:bg-[#2F8F4E]"
            >
              <Plus size={14} />
              Create Plan
            </button>
          </form>
        </section>

        {/* Invoices */}
        {invoices.length > 0 && (
          <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-bold">Organization Invoices</h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5ECE2] text-[#55705D]">
                    <th className="py-2 pr-4">Invoice</th>
                    <th className="py-2 pr-4">Organization</th>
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
                      <td className="py-2.5 pr-4">{inv.organization_name || inv.org_id}</td>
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
          </section>
        )}

        {/* Payments Review */}
        <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-bold">{t("org.admin.paymentsQueueTitle")}</h2>
          {payments.length === 0 ? (
            <p className="mt-3 text-xs text-[#5B6F62]">{t("org.billing.noPayments")}</p>
          ) : (
            <div className="mt-4 space-y-3">
              {payments.map((pay) => (
                <div
                  key={pay.payment_id}
                  className="flex flex-col gap-3 rounded-xl border border-[#E5ECE2] bg-[#FAFBF7] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-[#173B28]">
                      {pay.organization_name} ({pay.org_id}) ·{" "}
                      <span className="uppercase">{pay.plan_code}</span>
                    </p>
                    <p className="text-[#5B6F62]">
                      {t("org.billing.txReference")}:{" "}
                      <span className="font-mono font-semibold">
                        {pay.transaction_reference}
                      </span>{" "}
                      · {pay.amount_display} ·{" "}
                      {t(`org.paymentStates.${pay.status}`)}
                    </p>
                    {pay.notes && (
                      <p className="text-[#5B6F62]">{pay.notes}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {pay.has_proof && (
                      <button
                        type="button"
                        onClick={() => void handleViewProof(pay.payment_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#BFD5C2] bg-white px-3 py-1.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
                      >
                        <ExternalLink size={13} />
                        {t("org.admin.viewProof")}
                      </button>
                    )}

                    {(pay.status === "pending_review" ||
                      pay.status === "webhook_pending") && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleApprove(pay.payment_id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#2F8F4E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#176B3A]"
                        >
                          <Check size={13} />
                          {t("org.admin.approveButton")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReject(pay.payment_id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                        >
                          <X size={13} />
                          {t("org.admin.rejectButton")}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
