import { useTranslation } from "react-i18next";
import { useLanguage } from "../context/LanguageContext";
import type { Language } from "../types/session";

const choices: { value: Language; label: string }[] = [
  { value: "en", label: "EN" },
  { value: "am", label: "አማ" },
  { value: "om", label: "OM" },
  { value: "ti", label: "ትግ" },
];

export default function LanguageSwitcher({
  inline = false,
}: {
  inline?: boolean;
} = {}) {
  const { language, setLanguage } = useLanguage();
  const { t } = useTranslation();

  return (
    <div
      role="group"
      aria-label={t("language.select")}
      className={`${
        inline
          ? "inline-flex"
          : "fixed bottom-4 right-4 z-[100] flex shadow-lg"
      } items-center gap-1 rounded-full border border-white/45 bg-white/30 p-1 backdrop-blur-[18px]`}
    >
      {choices.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={language === choice.value}
          aria-label={t(`language.${choice.value}`)}
          onClick={() => setLanguage(choice.value)}
          className={`min-h-[36px] min-w-[40px] rounded-full px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5CE1E6] ${
            language === choice.value
              ? "bg-[#1E262C] text-white shadow-[0_0_12px_rgba(92,225,230,0.45)] ring-1 ring-[#7FFFD4]/70"
              : "text-[#1E262C] hover:bg-white/40"
          }`}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
