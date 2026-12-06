import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Mic, MicOff } from "lucide-react";
import { useLanguage } from "../../context/LanguageContext";
import type { Language } from "../../types/session";

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResult {
  0: SpeechRecognitionAlternative;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const LANG_TO_BCP47: Record<Language, string> = {
  en: "en-US",
  am: "am-ET",
  om: "om-ET",
  ti: "ti-ET",
};

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

interface DictationButtonProps {
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
}

export default function DictationButton({
  value,
  onChange,
  disabled = false,
}: DictationButtonProps) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [listening, setListening] = useState(false);
  const [unsupported, setUnsupported] = useState(() => !getSpeechCtor());
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    setUnsupported(!getSpeechCtor());
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setListening(false);
    }
  }, [language]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
    };
  }, []);

  if (unsupported) {
    return (
      <p className="text-xs text-[#495863]">
        {t("dictation.unsupported", "Voice typing is not available in this browser for the selected language. Please type your text.")}
      </p>
    );
  }

  function toggleListening() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechCtor();
    if (!Ctor) {
      setUnsupported(true);
      return;
    }

    const recognition = new Ctor();
    recognition.lang = LANG_TO_BCP47[language] || "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i]?.isFinal) {
          transcript += event.results[i][0]?.transcript || "";
        }
      }
      const clean = transcript.trim();
      if (clean) {
        const current = valueRef.current;
        const spacer = current && !current.endsWith(" ") ? " " : "";
        onChange(`${current}${spacer}${clean}`);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      if (
        event.error === "language-not-supported" ||
        event.error === "service-not-allowed"
      ) {
        setUnsupported(true);
      }
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={disabled}
        onClick={toggleListening}
        aria-pressed={listening}
        className="civic-btn civic-btn-secondary px-3.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#5CE1E6] focus:ring-offset-2"
      >
        {listening ? (
          <>
            <MicOff className="h-4 w-4" aria-hidden="true" />
            {t("dictation.stop", "Stop voice typing")}
          </>
        ) : (
          <>
            <Mic className="h-4 w-4" aria-hidden="true" />
            {t("dictation.start", "Voice type")}
          </>
        )}
      </button>
      <span className="text-xs text-[#495863]">
        {listening
          ? t("dictation.listening", "Listening... speak clearly. Nothing is recorded as audio.")
          : t("dictation.hint", "Text only. No audio is saved or uploaded.")}
      </span>
    </div>
  );
}
