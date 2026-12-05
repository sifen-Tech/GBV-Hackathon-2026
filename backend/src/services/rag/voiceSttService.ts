import { GoogleGenerativeAI } from "@google/generative-ai";
import type { RagLanguage } from "../../models/RagDocument";
import {
  LANGUAGE_LABELS,
  detectLanguage,
  isSupportedLanguage,
  normalizeText,
} from "./languageService";

export type SttSupportLevel =
  | "supported"
  | "best_effort_review_recommended"
  | "unsupported"
  | "unconfigured";

export interface LanguageVoiceCapability {
  language: RagLanguage;
  label: string;
  text_rag: boolean;
  cross_lingual_retrieval: boolean;
  stt_server_supported: boolean;
  stt_support_level: SttSupportLevel;
  stt_provider: string;
  stt_browser_web_speech_locale: string | null;
  stt_note: string;
  tts_server_supported: boolean;
  tts_note: string;
}

export interface VoiceTranscriptionResult {
  ok: boolean;
  transcriptionSupported: boolean;
  provider: string;
  supportLevel: SttSupportLevel;
  transcript: string;
  detectedLanguage: RagLanguage | null;
  needsReview: boolean;
  message: string;
}

export function getActiveSttProvider():
  | "gemini_multimodal"
  | "openai_whisper"
  | "none" {
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini_multimodal";
  if (process.env.OPENAI_API_KEY?.trim()) return "openai_whisper";
  return "none";
}

/**
 * Returns verified, honest capabilities for all 4 languages without overclaiming.
 */
export function getVoiceAndLanguageCapabilities(): {
  stt_provider: string;
  tts_provider: string;
  languages: LanguageVoiceCapability[];
} {
  const sttProvider = getActiveSttProvider();

  const buildCapability = (
    language: RagLanguage,
    webSpeechLocale: string | null,
    geminiNote: string,
    whisperSupported: boolean,
    whisperNote: string,
    ttsNote: string,
  ): LanguageVoiceCapability => {
    let stt_server_supported = false;
    let stt_support_level: SttSupportLevel = "unconfigured";
    let stt_note =
      "No server STT provider configured (set GEMINI_API_KEY). Users can type or use browser dictation where supported.";

    if (sttProvider === "gemini_multimodal") {
      stt_server_supported = true;
      stt_support_level =
        language === "en" || language === "am"
          ? "supported"
          : "best_effort_review_recommended";
      stt_note = geminiNote;
    } else if (sttProvider === "openai_whisper") {
      stt_server_supported = whisperSupported;
      stt_support_level = whisperSupported ? "supported" : "unsupported";
      stt_note = whisperNote;
    }

    return {
      language,
      label: LANGUAGE_LABELS[language],
      text_rag: true,
      cross_lingual_retrieval: true,
      stt_server_supported,
      stt_support_level,
      stt_provider: sttProvider,
      stt_browser_web_speech_locale: webSpeechLocale,
      stt_note,
      tts_server_supported: false,
      tts_note: ttsNote,
    };
  };

  return {
    stt_provider: sttProvider,
    tts_provider: "browser_speech_synthesis_dynamic",
    languages: [
      buildCapability(
        "en",
        "en-US",
        "Supported via Gemini multimodal audio transcription. User review is always available.",
        true,
        "Supported via OpenAI Whisper.",
        "Uses browser SpeechSynthesis when an English voice is installed on the device.",
      ),
      buildCapability(
        "am",
        "am-ET",
        "Supported via Gemini multimodal audio transcription. User review/editing is recommended.",
        true,
        "Supported via OpenAI Whisper (accuracy may vary by dialect/noise; review recommended).",
        "Uses browser SpeechSynthesis ONLY if an Amharic (am-ET) voice is installed on the user's OS/browser.",
      ),
      buildCapability(
        "om",
        null,
        "Best-effort via Gemini multimodal audio understanding (low-resource language). Users are prompted to review and edit the transcript before submitting.",
        false,
        "Not officially supported by OpenAI Whisper. Use text input or review/edit manually.",
        "No server TTS configured; standard browsers typically lack Afaan Oromo SpeechSynthesis voices (hidden unless device reports an om voice).",
      ),
      buildCapability(
        "ti",
        null,
        "Best-effort via Gemini multimodal audio understanding (low-resource language). Users are prompted to review and edit the transcript before submitting.",
        false,
        "Not officially supported by OpenAI Whisper. Use text input or review/edit manually.",
        "No server TTS configured; standard browsers typically lack Tigrigna SpeechSynthesis voices (hidden unless device reports a ti voice).",
      ),
    ],
  };
}

export async function transcribeVoiceAudio(params: {
  buffer: Buffer;
  mimeType: string;
  preferredLanguage?: RagLanguage | "auto";
}): Promise<VoiceTranscriptionResult> {
  const { buffer, mimeType, preferredLanguage = "auto" } = params;
  const provider = getActiveSttProvider();

  if (provider === "none") {
    return {
      ok: false,
      transcriptionSupported: false,
      provider: "none",
      supportLevel: "unconfigured",
      transcript: "",
      detectedLanguage:
        preferredLanguage !== "auto" ? preferredLanguage : null,
      needsReview: true,
      message:
        "Server speech-to-text is not configured (GEMINI_API_KEY not set). Please review, dictate via browser (if supported), or type your message below.",
    };
  }

  if (provider === "gemini_multimodal") {
    try {
      const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!.trim());
      const model = genAI.getGenerativeModel({
        model: process.env.GEMINI_STT_MODEL?.trim() || "gemini-2.5-flash",
      });

      const langHint =
        preferredLanguage !== "auto" && isSupportedLanguage(preferredLanguage)
          ? `Expected language hint: ${LANGUAGE_LABELS[preferredLanguage]} (${preferredLanguage}).`
          : "The speaker may speak English (en), Amharic (am), Afaan Oromo (om), or Tigrigna (ti).";

      const result = await model.generateContent([
        {
          inlineData: {
            mimeType: mimeType.split(";")[0].trim(),
            data: buffer.toString("base64"),
          },
        },
        {
          text: `Transcribe the spoken audio accurately in its original script and language. ${langHint}
Return ONLY valid JSON:
{
  "transcript": "verbatim transcription text",
  "detected_language": "en" | "am" | "om" | "ti"
}
If the audio is silent or unintelligible, return {"transcript": "", "detected_language": "en"}.`,
        },
      ]);

      const rawText = result.response.text()?.trim() || "";
      let transcript = "";
      let detectedLanguage: RagLanguage | null =
        preferredLanguage !== "auto" ? preferredLanguage : null;

      try {
        const cleaned = rawText
          .replace(/^```(?:json)?/i, "")
          .replace(/```$/i, "")
          .trim();
        const parsed = JSON.parse(cleaned);
        transcript = normalizeText(String(parsed.transcript || ""));
        if (isSupportedLanguage(parsed.detected_language)) {
          detectedLanguage = parsed.detected_language;
        }
      } catch {
        transcript = normalizeText(rawText);
      }

      if (transcript && !detectedLanguage) {
        detectedLanguage = detectLanguage(transcript).language;
      }

      const activeLang = detectedLanguage ?? "en";
      const supportLevel: SttSupportLevel =
        activeLang === "en" || activeLang === "am"
          ? "supported"
          : "best_effort_review_recommended";

      if (!transcript) {
        return {
          ok: false,
          transcriptionSupported: true,
          provider: "gemini_multimodal",
          supportLevel,
          transcript: "",
          detectedLanguage,
          needsReview: true,
          message:
            "No clear speech was detected in the recording. Please record again or type your message below.",
        };
      }

      return {
        ok: true,
        transcriptionSupported: true,
        provider: "gemini_multimodal",
        supportLevel,
        transcript,
        detectedLanguage,
        needsReview: true,
        message:
          supportLevel === "best_effort_review_recommended"
            ? "Transcription generated (best-effort for this language). Please review and correct any words before sending."
            : "Transcription ready. You can review or edit it before sending.",
      };
    } catch (err) {
      return {
        ok: false,
        transcriptionSupported: true,
        provider: "gemini_multimodal",
        supportLevel: "best_effort_review_recommended",
        transcript: "",
        detectedLanguage:
          preferredLanguage !== "auto" ? preferredLanguage : null,
        needsReview: true,
        message:
          err instanceof Error
            ? `Transcription failed: ${err.message}. You can type your message directly.`
            : "Transcription failed. You can type your message directly.",
      };
    }
  }

  // OpenAI Whisper path: explicitly refuse unsupported om/ti rather than pretending support
  if (preferredLanguage === "om" || preferredLanguage === "ti") {
    return {
      ok: false,
      transcriptionSupported: false,
      provider: "openai_whisper",
      supportLevel: "unsupported",
      transcript: "",
      detectedLanguage: preferredLanguage,
      needsReview: true,
      message: `OpenAI Whisper does not officially support ${LANGUAGE_LABELS[preferredLanguage]}. Please type your message or configure GEMINI_API_KEY.`,
    };
  }

  try {
    const cleanMime = mimeType.split(";")[0].trim() || "audio/webm";
    const ext = cleanMime.includes("mp4")
      ? "m4a"
      : cleanMime.includes("ogg")
        ? "ogg"
        : cleanMime.includes("mpeg")
          ? "mp3"
          : "webm";

    const form = new FormData();
    const audioBlob = new Blob([new Uint8Array(buffer)], { type: cleanMime });
    form.append("file", audioBlob, `recording.${ext}`);
    form.append("model", process.env.OPENAI_STT_MODEL?.trim() || "whisper-1");
    if (preferredLanguage === "en" || preferredLanguage === "am") {
      form.append("language", preferredLanguage);
    }

    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY!.trim()}`,
      },
      body: form,
    });

    const data = (await res.json()) as { text?: string; error?: { message?: string } };
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenAI Whisper HTTP ${res.status}`);
    }

    const transcript = normalizeText(data.text || "");
    const detectedLanguage = transcript
      ? detectLanguage(transcript, preferredLanguage === "am" ? "am" : "en").language
      : preferredLanguage === "am"
        ? "am"
        : "en";

    return {
      ok: Boolean(transcript),
      transcriptionSupported: true,
      provider: "openai_whisper",
      supportLevel: "supported",
      transcript,
      detectedLanguage,
      needsReview: true,
      message: transcript
        ? "Transcription ready. You can review or edit it before sending."
        : "No speech detected in audio recording.",
    };
  } catch (err) {
    return {
      ok: false,
      transcriptionSupported: true,
      provider: "openai_whisper",
      supportLevel: "supported",
      transcript: "",
      detectedLanguage: preferredLanguage !== "auto" ? preferredLanguage : null,
      needsReview: true,
      message:
        err instanceof Error
          ? `OpenAI Whisper transcription failed: ${err.message}. You can type your message directly.`
          : "Transcription failed. You can type your message directly.",
    };
  }
}
