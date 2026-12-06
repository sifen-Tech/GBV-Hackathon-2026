import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Languages, RotateCw } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import { API_BASE_URL } from "./constants";

const clientMemoryCache = new Map<string, { text: string; sourceLang: string }>();

interface TranslatedTextProps {
  text: string;
  contentType?: "justice" | "civic" | "awareness";
  contentId?: string;
  field?: string;
  isAdmin?: boolean;
  className?: string;
}

export default function TranslatedText({
  text,
  contentType,
  contentId,
  field,
  isAdmin = false,
  className = "",
}: TranslatedTextProps) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [translated, setTranslated] = useState<string | null>(null);
  const [sourceLang, setSourceLang] = useState<string>("");
  const [showOriginal, setShowOriginal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    const trimmed = text.trim();
    if (!trimmed) {
      setTranslated(null);
      return;
    }

    const cacheKey =
      contentType && contentId && field
        ? `${language}::${contentType}::${contentId}::${field}`
        : `${language}::${trimmed}`;
    const hit = clientMemoryCache.get(cacheKey);
    if (hit) {
      setTranslated(hit.text);
      setSourceLang(hit.sourceLang);
      setFailed(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setFailed(false);

    const endpoint = isAdmin ? "/api/admin/translate" : "/api/translate";
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (isAdmin) {
      const token = localStorage.getItem("adminToken");
      if (token) headers.Authorization = `Bearer ${token}`;
    }

    const payload =
      contentType && contentId && field
        ? { contentType, contentId, field, targetLang: language }
        : { text: trimmed, targetLang: language };

    fetch(`${API_BASE_URL}${endpoint}`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Translation unavailable");
        return res.json();
      })
      .then((data: { translatedText?: string; detectedSourceLang?: string }) => {
        if (!active) return;
        if (
          data.translatedText &&
          data.detectedSourceLang !== language &&
          data.translatedText.trim() !== trimmed
        ) {
          clientMemoryCache.set(cacheKey, {
            text: data.translatedText,
            sourceLang: data.detectedSourceLang || "auto",
          });
          setTranslated(data.translatedText);
          setSourceLang(data.detectedSourceLang || "auto");
        } else {
          setTranslated(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setTranslated(null);
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [contentId, contentType, field, isAdmin, language, retryTick, text]);

  const displayedText = showOriginal || !translated ? text : translated;

  return (
    <div className={className}>
      <span>{displayedText}</span>
      {loading && (
        <span className="mt-1 block text-xs text-[#495863]">
          {t("member4.translate.translating")}
        </span>
      )}
      {!loading && failed && (
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#495863]">
          <span>{t("member4.translate.unavailable")}</span>
          <button
            type="button"
            onClick={() => setRetryTick((n) => n + 1)}
            className="inline-flex items-center gap-1 font-semibold text-[#1E262C] underline hover:no-underline focus:outline-none focus:ring-2 focus:ring-[#5CE1E6]"
          >
            <RotateCw className="h-3 w-3" aria-hidden="true" />
            {t("member4.common.tryAgain")}
          </button>
        </div>
      )}
      {!loading && translated && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
          {!showOriginal && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#5CE1E6]/50 bg-white/45 px-2.5 py-0.5 font-medium text-[#1E262C]">
              <Languages className="h-3 w-3" aria-hidden="true" />
              {t("member4.translate.badge")}
              {sourceLang ? ` (${sourceLang})` : ""}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowOriginal((prev) => !prev)}
            className="font-semibold text-[#1E262C] underline underline-offset-2 hover:no-underline focus:outline-none focus:ring-2 focus:ring-[#5CE1E6]"
          >
            {showOriginal
              ? t("member4.translate.showTranslation")
              : t("member4.translate.viewOriginal")}
          </button>
        </div>
      )}
    </div>
  );
}
