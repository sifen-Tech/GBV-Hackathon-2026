import { useTranslation } from "react-i18next";
import { LogOut } from "lucide-react";
import { useVoiceRecorder } from "../context/VoiceRecorderContext";

interface QuickExitProps {
  onExit?: () => void;
  inline?: boolean;
  className?: string;
}

export function executeQuickExit(): void {
  window.location.replace("https://www.google.com");
}

export default function QuickExit({
  onExit,
  inline = false,
  className = "",
}: QuickExitProps = {}) {
  const { t } = useTranslation();
  const { cancelRecording } = useVoiceRecorder();

  const handleQuickExit = () => {
    // Stop active recording, release microphone tracks, discard chunks, and upload nothing
    // BEFORE running any Quick Exit redirect.
    cancelRecording();

    if (onExit) {
      onExit();
      return;
    }

    executeQuickExit();
  };

  return (
    <button
      type="button"
      onClick={handleQuickExit}
      aria-label={t("quickExit")}
      className={`${
        inline ? "relative" : "fixed right-5 top-5 z-50"
      } glass-dark-pill min-h-[44px] gap-2 px-5 py-2.5 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5CE1E6] focus-visible:ring-offset-2 ${className}`}
    >
      <LogOut size={15} aria-hidden="true" className="text-[#7FFFD4]" />
      <span>{t("quickExit")}</span>
    </button>
  );
}
