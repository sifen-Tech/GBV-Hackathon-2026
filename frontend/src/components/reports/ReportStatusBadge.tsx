import { useTranslation } from "react-i18next";
import type { ReportStatus } from "../../api/reportApi";

const STATUS_STYLES: Record<ReportStatus, string> = {
  Submitted: "border-white/50 bg-white/40 text-[#1E262C]",
  Received: "border-[#7FFFD4]/60 bg-[#7FFFD4]/20 text-[#1E262C]",
  "Under Review": "border-[#5CE1E6]/65 bg-[#5CE1E6]/20 text-[#1E262C]",
  "Additional Information Requested":
    "border-amber-300/70 bg-amber-50/75 text-amber-900",
  Referred: "border-sky-300/70 bg-sky-50/75 text-sky-900",
  Closed: "border-white/40 bg-white/25 text-[#495863]",
};

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const { t } = useTranslation();

  const statusKeyMap: Record<ReportStatus, string> = {
    Submitted: "report.status.submitted",
    Received: "report.status.received",
    "Under Review": "report.status.underReview",
    "Additional Information Requested": "report.status.infoRequested",
    Referred: "report.status.referred",
    Closed: "report.status.closed",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        STATUS_STYLES[status] || STATUS_STYLES.Submitted
      }`}
    >
      {t(statusKeyMap[status] || "report.status.submitted")}
    </span>
  );
}

export function UrgentBadge() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">
      <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
      {t("report.badges.urgent")}
    </span>
  );
}

export function NeedsReviewBadge() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      {t("report.badges.needsHumanReview")}
    </span>
  );
}
