import { useEffect, useState } from "react";
import { Building2, DollarSign, Download, Megaphone, RefreshCw } from "lucide-react";
import { adminFetchRevenueReport, type AdminRevenueReport } from "../../api/adApi";

export default function AdminRevenueReports() {
  const [report, setReport] = useState<AdminRevenueReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminFetchRevenueReport();
      setReport(data);
    } catch {
      setError("Failed to load revenue and financial reports.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleExportCsv = () => {
    if (!report) return;
    const rows = [
      ["Category", "Reference", "Entity", "Amount", "Status", "Demo", "Date"].join(","),
      ...report.organization_transactions.map((tx) =>
        [
          "Organization Subscription",
          tx.payment_id,
          `"${tx.organization_name.replace(/"/g, '""')}"`,
          tx.amount ?? 0,
          tx.status,
          tx.is_demo ? "DEMO" : "REAL",
          new Date(tx.created_at).toISOString(),
        ].join(","),
      ),
      ...report.ad_campaigns.map((ad) =>
        [
          "Advertisement Campaign",
          ad.ad_id,
          `"${(ad.advertiser_company || ad.advertiser_name).replace(/"/g, '""')}"`,
          ad.agreed_payment,
          ad.payment_status,
          ad.is_demo_payment ? "DEMO" : "REAL",
          new Date(ad.created_at).toISOString(),
        ].join(","),
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `safepath-financial-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <main className="min-h-screen bg-[#FAFBF7] px-4 py-7 text-[#173B28] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-col gap-4 rounded-2xl border border-[#DCE9D8] bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#2F8F4E]">
              Financial Overview
            </p>
            <h1 className="mt-1 text-2xl font-bold">
              Revenue and Financial Reports
            </h1>
            <p className="mt-1 text-sm text-[#5B6F62]">
              Confirmed revenue is strictly separated from simulated demo
              transactions and pending payments.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report}
              className="inline-flex items-center gap-2 rounded-xl bg-[#2F8F4E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#176B3A] disabled:opacity-50"
            >
              <Download size={14} />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#BFD5C2] bg-white px-4 py-2.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3]"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div className="rounded-xl bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {loading || !report ? (
          <p className="text-sm text-[#5B6F62]">Loading financial report...</p>
        ) : (
          <>
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#55705D]">
                  <span>Confirmed Total</span>
                  <DollarSign size={16} className="text-[#2F8F4E]" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-[#176B3A]">
                  {report.summary.total_confirmed_revenue.toLocaleString()}{" "}
                  {report.currency}
                </p>
                <p className="mt-1 text-xs text-[#5B6F62]">
                  Verified bank transfers &amp; confirmed ad payments
                </p>
              </article>

              <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#55705D]">
                  <span>Organization Revenue</span>
                  <Building2 size={16} className="text-[#2F8F4E]" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold">
                  {report.summary.confirmed_organization_revenue.toLocaleString()}{" "}
                  {report.currency}
                </p>
                <p className="mt-1 text-xs text-[#5B6F62]">
                  Pending: {report.summary.pending_organization_revenue.toLocaleString()}{" "}
                  {report.currency}
                </p>
              </article>

              <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#55705D]">
                  <span>Ad Revenue</span>
                  <Megaphone size={16} className="text-[#2F8F4E]" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold">
                  {report.summary.confirmed_ad_revenue.toLocaleString()}{" "}
                  {report.currency}
                </p>
                <p className="mt-1 text-xs text-[#5B6F62]">
                  Pending: {report.summary.pending_ad_revenue.toLocaleString()}{" "}
                  {report.currency}
                </p>
              </article>

              <article className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm">
                <p className="text-xs font-semibold uppercase text-amber-900">
                  Demo Transactions [DEMO]
                </p>
                <p className="mt-2 font-mono text-2xl font-bold text-amber-900">
                  {report.summary.total_demo_revenue.toLocaleString()}{" "}
                  {report.currency}
                </p>
                <p className="mt-1 text-xs text-amber-800">
                  Simulated gateway / demo ad totals (excluded from real revenue)
                </p>
              </article>
            </section>

            {/* Organization Transactions */}
            <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-base font-bold">
                Organization Subscription Transactions
              </h2>
              {report.organization_transactions.length === 0 ? (
                <p className="mt-3 text-xs text-[#5B6F62]">
                  No organization transactions recorded yet.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5ECE2] text-[#55705D]">
                        <th className="py-2 pr-4">Payment ID</th>
                        <th className="py-2 pr-4">Organization</th>
                        <th className="py-2 pr-4">Plan</th>
                        <th className="py-2 pr-4">Provider</th>
                        <th className="py-2 pr-4">Amount</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF4EB]">
                      {report.organization_transactions.map((tx) => (
                        <tr key={tx.payment_id}>
                          <td className="py-2.5 pr-4 font-mono">{tx.payment_id}</td>
                          <td className="py-2.5 pr-4">{tx.organization_name}</td>
                          <td className="py-2.5 pr-4 uppercase">{tx.plan_code}</td>
                          <td className="py-2.5 pr-4">
                            {tx.is_demo ? "Demo Gateway [DEMO]" : "Bank Transfer"}
                          </td>
                          <td className="py-2.5 pr-4">{tx.amount_display}</td>
                          <td className="py-2.5 pr-4">
                            <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 font-semibold text-[#176B3A]">
                              {tx.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-[#5B6F62]">
                            {new Date(tx.created_at).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Ad Revenue Ledger */}
            <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm sm:p-6">
              <h2 className="text-base font-bold">
                Advertisement Campaign Revenue Ledger
              </h2>
              {report.ad_campaigns.length === 0 ? (
                <p className="mt-3 text-xs text-[#5B6F62]">
                  No advertisement campaigns recorded yet.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5ECE2] text-[#55705D]">
                        <th className="py-2 pr-4">Campaign</th>
                        <th className="py-2 pr-4">Advertiser</th>
                        <th className="py-2 pr-4">Placement</th>
                        <th className="py-2 pr-4">Agreed Payment</th>
                        <th className="py-2 pr-4">Payment Status</th>
                        <th className="py-2">Performance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF4EB]">
                      {report.ad_campaigns.map((ad) => (
                        <tr key={ad.ad_id}>
                          <td className="py-2.5 pr-4 font-semibold">
                            {ad.campaign_name}
                          </td>
                          <td className="py-2.5 pr-4">
                            {ad.advertiser_company || ad.advertiser_name}
                          </td>
                          <td className="py-2.5 pr-4">
                            {ad.placement.replace(/_/g, " ")}
                          </td>
                          <td className="py-2.5 pr-4 font-mono">
                            {ad.agreed_payment} {ad.currency}
                          </td>
                          <td className="py-2.5 pr-4">
                            <span className="rounded-full bg-[#E7F1E3] px-2.5 py-0.5 font-semibold text-[#176B3A]">
                              {ad.payment_status}
                              {ad.is_demo_payment ? " [DEMO]" : ""}
                            </span>
                          </td>
                          <td className="py-2.5 font-mono text-[#5B6F62]">
                            {ad.impressions} imp · {ad.clicks} clicks ({ad.ctr_percent}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
