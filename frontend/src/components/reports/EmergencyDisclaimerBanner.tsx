import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function EmergencyDisclaimerBanner({
  className = "",
}: {
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <div
      role="note"
      className={`flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-sm text-amber-950 ${className}`}
    >
      <AlertTriangle
        size={18}
        className="mt-0.5 shrink-0 text-amber-700"
        aria-hidden="true"
      />
      <p className="leading-6">{t("report.emergencyDisclaimer")}</p>
    </div>
  );
}
