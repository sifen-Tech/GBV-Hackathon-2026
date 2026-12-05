import { useEffect, useState } from "react";
import { Download, Lock, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axios from "axios";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  downloadOrgStatisticsCsv,
  fetchOrgStatistics,
  type OrgStatisticsResponse,
} from "../../api/organizationApi";

export default function OrgStatisticsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [stats, setStats] = useState<OrgStatisticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    void fetchOrgStatistics()
      .then((res) => {
        setStats(res);
      })
      .catch((err) => {
        if (axios.isAxiosError(err) && err.response?.status === 403) {
          setUpgradeRequired(true);
        } else {
          setError(t("org.errors.loadStatistics"));
        }
      })
      .finally(() => setLoading(false));
  }, [t]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const blob = await downloadOrgStatisticsCsv();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `safelink-org-statistics.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError(t("org.errors.exportFailed"));
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#5B6F62] sm:px-8">
        {t("common.loading")}
      </div>
    );
  }

  if (upgradeRequired) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-8">
        <div className="rounded-2xl border border-[#DCE9D8] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E7F1E3] text-[#176B3A]">
            <Lock size={22} />
          </div>
          <h1 className="mt-4 text-xl font-bold text-[#173B28]">
            {t("org.statistics.upgradeTitle")}
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#5B6F62]">
            {t("org.statistics.upgradeBody")}
          </p>
          <button
            type="button"
            onClick={() => navigate("/org/dashboard/billing")}
            className="mt-6 rounded-xl bg-[#2F8F4E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#176B3A]"
          >
            {t("org.overview.manageBilling")}
          </button>
        </div>
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-red-600 sm:px-8">
        {error || t("org.errors.loadStatistics")}
      </div>
    );
  }

  const latest = stats.latest;
  const chartData = stats.history
    .slice()
    .reverse()
    .map((row) => ({
      period: row.period_label,
      activated: row.accounts_activated.value ?? 0,
      invitations: row.invitations_sent.value ?? 0,
    }));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#173B28]">
            {t("org.statistics.title")}
          </h1>
          <p className="mt-1 text-sm text-[#5B6F62]">
            {t("org.statistics.subtitle", {
              cadence: t(`org.cadence.${stats.cadence}`),
              min: stats.min_group_size,
            })}
          </p>
        </div>

        <button
          type="button"
          disabled={exporting || !latest}
          onClick={handleExportCsv}
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-[#BFD5C2] bg-white px-4 py-2.5 text-xs font-semibold text-[#176B3A] hover:bg-[#E7F1E3] disabled:opacity-50"
        >
          <Download size={15} />
          {exporting ? t("common.loading") : t("org.statistics.exportCsv")}
        </button>
      </header>

      <div className="flex items-start gap-3 rounded-2xl border border-[#2F8F4E]/25 bg-[#E7F1E3]/70 p-4 text-xs leading-5 text-[#173B28]">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-[#176B3A]" />
        <span>{t("org.statistics.privacyBanner", { min: stats.min_group_size })}</span>
      </div>

      {!latest ? (
        <div className="rounded-2xl border border-[#DCE9D8] bg-white p-8 text-center text-sm text-[#5B6F62]">
          {t("org.statistics.noBatchYet")}
        </div>
      ) : (
        <>
          {latest.suppressed_all && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
              {t("org.statistics.suppressedAllNotice", {
                min: latest.min_group_size,
              })}
            </div>
          )}

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#55705D]">
                {t("org.overview.seatsPurchased")}
              </p>
              <p className="mt-2 text-2xl font-bold text-[#173B28]">
                {latest.seats_purchased}
              </p>
            </article>

            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#55705D]">
                {t("org.statistics.invitationsSent")}
              </p>
              <p className="mt-2 text-2xl font-bold text-[#173B28]">
                {latest.invitations_sent.display}
              </p>
            </article>

            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#55705D]">
                {t("org.statistics.accountsActivated")}
              </p>
              <p className="mt-2 text-2xl font-bold text-[#173B28]">
                {latest.accounts_activated.display}
              </p>
            </article>

            <article className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#55705D]">
                {t("org.statistics.overallEngagement")}
              </p>
              <p className="mt-2 text-xl font-bold capitalize text-[#173B28]">
                {latest.overall_engagement.display}
              </p>
            </article>
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-[#173B28]">
                {t("org.statistics.awarenessViewsTitle")}
              </h2>
              <p className="mt-1 text-xs text-[#5B6F62]">
                {t("org.statistics.periodLabel", { period: latest.period_label })}
              </p>

              {latest.suppressed_all ? (
                <p className="mt-4 text-xs text-[#5B6F62]">
                  {t("org.statistics.fewerThanMin", { min: latest.min_group_size })}
                </p>
              ) : latest.awareness_views_by_topic.length === 0 ? (
                <p className="mt-4 text-xs text-[#5B6F62]">
                  {t("org.statistics.noAwarenessViews")}
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[#EEF4EB]">
                  {latest.awareness_views_by_topic.map((item) => (
                    <li
                      key={item.topic}
                      className="flex items-center justify-between py-2.5 text-sm"
                    >
                      <span className="capitalize text-[#244C33]">{item.topic}</span>
                      <span className="font-semibold text-[#173B28]">
                        {item.views.display}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-[#173B28]">
                {t("org.statistics.trainingCompletionTitle")}
              </h2>
              <p className="mt-2 text-2xl font-bold text-[#176B3A]">
                {latest.training_completion_rate.display}
              </p>
              <p className="mt-2 text-xs leading-5 text-[#5B6F62]">
                {t("org.statistics.trainingPlaceholderNote")}
              </p>
            </div>
          </section>

          {stats.analytics_enabled && chartData.length > 0 && (
            <section className="rounded-2xl border border-[#DCE9D8] bg-white p-5 shadow-sm">
              <h2 className="text-base font-bold text-[#173B28]">
                {t("org.statistics.analyticsTitle")}
              </h2>
              <p className="mt-1 text-xs text-[#5B6F62]">
                {t("org.statistics.analyticsSubtitle")}
              </p>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid stroke="#DCE9D8" strokeDasharray="3 5" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 12, fill: "#5B6F62" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#5B6F62" }} />
                    <Tooltip />
                    <Bar
                      dataKey="invitations"
                      name={t("org.statistics.invitationsSent")}
                      fill="#A7D3B1"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="activated"
                      name={t("org.statistics.accountsActivated")}
                      fill="#2F8F4E"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
