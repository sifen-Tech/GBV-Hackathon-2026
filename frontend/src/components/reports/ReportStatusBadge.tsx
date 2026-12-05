import { useTranslation } from "react-i18next";
import type { ReportStatus } from "../../api/reportApi";

const STATUS_STYLES: Record<ReportStatus, string> = {
  Submitted: "border-[#CFE0CB] bg-[#F2F7EF] text-[#176B3A]",
  Received: "border-[#BBD8C0] bg-[#E7F1E3] text-[#176B3A]",
  "Under Review": "border-[#9EC6A8] bg-[#E7F1E3] text-[#173B28]",
  "Additional Information Requested":
    "border-amber-300 bg-amber-50 text-amber-900",
  Referred: "border-sky-200 bg-sky-50 text-sky-900",
  Closed: "border-[#DCE8D9] bg-[#F4F7F2] text-[#607568]",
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
