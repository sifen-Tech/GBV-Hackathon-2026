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
      className={`glass-subcard flex items-start gap-3 border-amber-300/60 bg-amber-50/65 p-4 text-sm text-[#1E262C] ${className}`}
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
