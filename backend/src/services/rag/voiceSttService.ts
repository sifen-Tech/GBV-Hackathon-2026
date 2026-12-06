import { randomUUID } from "crypto";
import type { RagLanguage } from "../../models/RagDocument";
import {
  LANGUAGE_LABELS,
  detectLanguage,
  isSupportedLanguage,
  normalizeText,
} from "./languageService";

const DEFAULT_ADDIS_STT_URL =
  "https://api.addisassistant.com/api/v1/scribe/transcribe";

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
  | "addis_scribe"
  | "openai_whisper"
  | "none" {
  if (process.env.ADDIS_API_KEY?.trim()) return "addis_scribe";
  if (process.env.OPENAI_API_KEY?.trim()) return "openai_whisper";
  return "none";
}

function getAddisSttEndpoint(): string {
  const explicit = process.env.ADDIS_STT_URL?.trim();
  const baseUrl = explicit
    ? explicit
    : process.env.ADDIS_API_URL?.trim()
      ? new URL("/api/v1/scribe/transcribe", process.env.ADDIS_API_URL.trim()).toString()
      : DEFAULT_ADDIS_STT_URL;

  const parsed = new URL(baseUrl);
  const isLocalTestHost =
    parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !isLocalTestHost) {
    throw new Error("ADDIS_STT_URL must use HTTPS.");
  }
  return parsed.toString();
}

function resolveAudioExtension(mimeType: string): { cleanMime: string; ext: string } {
  const cleanMime = mimeType.split(";")[0].trim().toLowerCase() || "audio/webm";
  const ext = cleanMime.includes("wav")
    ? "wav"
    : cleanMime.includes("mp4") || cleanMime.includes("m4a")
      ? "m4a"
      : cleanMime.includes("ogg")
        ? "ogg"
        : cleanMime.includes("mpeg") || cleanMime.includes("mp3")
          ? "mp3"
          : cleanMime.includes("flac")
            ? "flac"
            : "webm";
  return { cleanMime, ext };
}

/**
 * Returns verified capabilities for all 4 languages (`en`, `am`, `om`, `ti`)
 * using Addis AI Scribe when ADDIS_API_KEY is configured.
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
    addisNote: string,
    whisperSupported: boolean,
    whisperNote: string,
    ttsNote: string,
  ): LanguageVoiceCapability => {
    let stt_server_supported = false;
    let stt_support_level: SttSupportLevel = "unconfigured";
    let stt_note =
      "No server STT provider configured (set ADDIS_API_KEY). Users can type or edit text manually.";

    if (sttProvider === "addis_scribe") {
      stt_server_supported = true;
      stt_support_level = "supported";
      stt_note = addisNote;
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
        "Supported via Addis AI Scribe speech-to-text. Review and edit before sending.",
        true,
        "Supported via OpenAI Whisper.",
        "Uses browser SpeechSynthesis when an English voice is installed on the device.",
      ),
      buildCapability(
        "am",
        "am-ET",
        "Supported via Addis AI Scribe speech-to-text. Review and edit before sending.",
        true,
        "Supported via OpenAI Whisper (accuracy may vary by dialect/noise; review recommended).",
        "Uses browser SpeechSynthesis ONLY if an Amharic (am-ET) voice is installed on the user's OS/browser.",
      ),
      buildCapability(
        "om",
        null,
        "Supported via Addis AI Scribe (Afaan Oromo speech-to-text). Review and edit before sending.",
        false,
        "Not officially supported by OpenAI Whisper. Configure ADDIS_API_KEY or type your message.",
        "No server TTS configured; standard browsers typically lack Afaan Oromo SpeechSynthesis voices.",
      ),
      buildCapability(
        "ti",
        null,
        "Supported via Addis AI Scribe (Tigrigna speech-to-text). Review and edit before sending.",
        false,
        "Not officially supported by OpenAI Whisper. Configure ADDIS_API_KEY or type your message.",
        "No server TTS configured; standard browsers typically lack Tigrigna SpeechSynthesis voices.",
      ),
    ],
  };
}

async function transcribeWithAddisScribe(params: {
  buffer: Buffer;
  mimeType: string;
  preferredLanguage: RagLanguage | "auto";
}): Promise<VoiceTranscriptionResult> {
  const apiKey = process.env.ADDIS_API_KEY!.trim();
  const { cleanMime, ext } = resolveAudioExtension(params.mimeType);
  const requestId = `safepath-${randomUUID()}`;
  const backend = process.env.ADDIS_STT_BACKEND?.trim() || "turbo";
  const timeoutMs = Number(process.env.ADDIS_STT_TIMEOUT_MS) || 30000;

  const endpoint = new URL(getAddisSttEndpoint());
  endpoint.searchParams.set("backend", backend);
  endpoint.searchParams.set("request_id", requestId);
  if (
    params.preferredLanguage !== "auto" &&
    isSupportedLanguage(params.preferredLanguage)
  ) {
    endpoint.searchParams.set("language", params.preferredLanguage);
  }

  const form = new FormData();
  const audioBlob = new Blob([new Uint8Array(params.buffer)], {
    type: cleanMime,
  });
  form.append("audio", audioBlob, `recording.${ext}`);

  const response = await fetch(endpoint.toString(), {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
    },
    body: form,
    signal: AbortSignal.timeout(timeoutMs),
  });

  const payload = (await response.json().catch(() => ({}))) as Record<
    string,
    any
  >;

  if (!response.ok) {
    const apiErrMsg =
      payload?.error?.message ||
      payload?.message ||
      `Addis AI Scribe HTTP ${response.status}`;
    throw new Error(String(apiErrMsg));
  }

  let rawTranscript =
    payload?.data?.text ??
    payload?.text ??
    payload?.data?.transcription ??
    payload?.transcript ??
    "";

  // Handle asynchronous HTTP 202 Scribe jobs if ever returned for longer audio
  if (
    response.status === 202 &&
    !rawTranscript &&
    typeof payload?.data?.poll_url === "string"
  ) {
    const pollUrl = new URL(payload.data.poll_url, endpoint.origin).toString();
    for (let attempt = 0; attempt < 8; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      const pollRes = await fetch(pollUrl, {
        headers: { "x-api-key": apiKey },
        signal: AbortSignal.timeout(10000),
      });
      const pollJson = (await pollRes.json().catch(() => ({}))) as Record<
        string,
        any
      >;
      const status = pollJson?.data?.status;
      if (status === "failed" || status === "error") {
        throw new Error(
          pollJson?.error?.message || "Addis AI Scribe transcription failed.",
        );
      }
      const candidate =
        pollJson?.data?.text ??
        pollJson?.text ??
        pollJson?.data?.transcription ??
        "";
      if (candidate || status === "completed" || status === "done") {
        rawTranscript = candidate;
        break;
      }
    }
  }

  const transcript = normalizeText(String(rawTranscript || ""));
  const fallbackLang: RagLanguage =
    params.preferredLanguage !== "auto" &&
    isSupportedLanguage(params.preferredLanguage)
      ? params.preferredLanguage
      : "am";

  const detectedLanguage: RagLanguage | null = transcript
    ? detectLanguage(transcript, fallbackLang).language
    : params.preferredLanguage !== "auto"
      ? params.preferredLanguage
      : null;

  if (!transcript) {
    return {
      ok: false,
      transcriptionSupported: true,
      provider: "addis_scribe",
      supportLevel: "supported",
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
    provider: "addis_scribe",
    supportLevel: "supported",
    transcript,
    detectedLanguage,
    needsReview: true,
    message:
      "Transcribed via Addis AI Scribe. Please review and edit before clicking Send.",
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
        "Server speech-to-text is not configured (ADDIS_API_KEY not set). Please type your message below.",
    };
  }

  if (provider === "addis_scribe") {
    try {
      return await transcribeWithAddisScribe({
        buffer,
        mimeType,
        preferredLanguage,
      });
    } catch (err) {
      return {
        ok: false,
        transcriptionSupported: true,
        provider: "addis_scribe",
        supportLevel: "supported",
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

  // OpenAI Whisper fallback (used only when ADDIS_API_KEY is absent and OPENAI_API_KEY is set)
  if (preferredLanguage === "om" || preferredLanguage === "ti") {
    return {
      ok: false,
      transcriptionSupported: false,
      provider: "openai_whisper",
      supportLevel: "unsupported",
      transcript: "",
      detectedLanguage: preferredLanguage,
      needsReview: true,
      message: `OpenAI Whisper does not officially support ${LANGUAGE_LABELS[preferredLanguage]}. Please configure ADDIS_API_KEY or type your message directly.`,
    };
  }

  try {
    const { cleanMime, ext } = resolveAudioExtension(mimeType);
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

    const data = (await res.json()) as {
      text?: string;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(data?.error?.message || `OpenAI Whisper HTTP ${res.status}`);
    }

    const transcript = normalizeText(data.text || "");
    const detectedLanguage = transcript
      ? detectLanguage(transcript, preferredLanguage === "am" ? "am" : "en")
          .language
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
      detectedLanguage:
        preferredLanguage !== "auto" ? preferredLanguage : null,
      needsReview: true,
      message:
        err instanceof Error
          ? `OpenAI Whisper transcription failed: ${err.message}. You can type your message directly.`
          : "Transcription failed. You can type your message directly.",
    };
  }
}
