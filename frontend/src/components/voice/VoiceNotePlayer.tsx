import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, Mic, Pause, Play, RotateCcw } from "lucide-react";
import {
  fetchSignedAudioUrl,
  formatAudioDuration,
  type VoiceAuthContext,
  type VoiceConversationKind,
} from "../../api/voiceAudioApi";

interface VoiceNotePlayerProps {
  conversationKind: VoiceConversationKind;
  conversationId: string;
  messageId: string;
  durationMs?: number;
  auth: VoiceAuthContext;
  tone?: "light" | "dark";
}

export default function VoiceNotePlayer({
  conversationKind,
  conversationId,
  messageId,
  durationMs = 0,
  auth,
  tone = "light",
}: VoiceNotePlayerProps) {
  const { t } = useTranslation();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const signedUrlRef = useRef<string | null>(null);
  const expiresAtRef = useRef<number>(0);
  const retriedRef = useRef<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [totalDurationSec, setTotalDurationSec] = useState(
    durationMs > 0 ? durationMs / 1000 : 0,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (durationMs > 0) {
      setTotalDurationSec(durationMs / 1000);
    }
  }, [durationMs]);

  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      signedUrlRef.current = null;
      expiresAtRef.current = 0;
    };
  }, [conversationId, messageId]);

  const loadFreshSignedUrl = async (): Promise<string> => {
    const res = await fetchSignedAudioUrl({
      kind: conversationKind,
      conversationId,
      messageId,
      auth,
    });
    signedUrlRef.current = res.url;
    expiresAtRef.current = Date.parse(res.expires_at) || Date.now() + 290_000;
    return res.url;
  };

  const playWithUrl = async (url: string) => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.src !== url) {
      audio.src = url;
    }
    await audio.play();
  };

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }

    setError(null);
    retriedRef.current = false;

    const isExpiringOrMissing =
      !signedUrlRef.current || Date.now() >= expiresAtRef.current - 10_000;

    if (isExpiringOrMissing) {
      try {
        setLoading(true);
        const freshUrl = await loadFreshSignedUrl();
        await playWithUrl(freshUrl);
        setPlaying(true);
      } catch {
        setError(t("voice.errors.audioUnavailable"));
        setPlaying(false);
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      setLoading(true);
      await playWithUrl(signedUrlRef.current!);
      setPlaying(true);
    } catch {
      // Signed URL may have expired on server; request a fresh one once.
      try {
        signedUrlRef.current = null;
        const freshUrl = await loadFreshSignedUrl();
        await playWithUrl(freshUrl);
        setPlaying(true);
      } catch {
        setError(t("voice.errors.audioUnavailable"));
        setPlaying(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAudioError = async () => {
    if (!playing || retriedRef.current) {
      setPlaying(false);
      setLoading(false);
      return;
    }

    retriedRef.current = true;
    signedUrlRef.current = null;
    try {
      setLoading(true);
      const freshUrl = await loadFreshSignedUrl();
      await playWithUrl(freshUrl);
      setPlaying(true);
    } catch {
      setError(t("voice.errors.audioUnavailable"));
      setPlaying(false);
    } finally {
      setLoading(false);
    }
  };

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    const nextSec = Number(event.target.value);
    setCurrentTimeSec(nextSec);
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = nextSec;
    }
  };

  const effectiveTotal =
    totalDurationSec > 0 ? totalDurationSec : durationMs > 0 ? durationMs / 1000 : 1;
  const progressPct = Math.min(
    100,
    Math.max(0, (currentTimeSec / effectiveTotal) * 100),
  );

  const isDark = tone === "dark";

  return (
    <div
      className="min-w-[210px] sm:min-w-[245px]"
      role="group"
      aria-label={t("voice.voiceNoteLabel")}
    >
      <div className="mb-1.5 flex items-center gap-1.5">
        <Mic
          size={12}
          aria-hidden="true"
          className={isDark ? "text-[#7FFFD4]" : "text-[#1E262C]"}
        />
        <span
          className={`text-[11px] font-semibold tracking-wide ${
            isDark ? "text-[#DCE4E8]" : "text-[#1E262C]"
          }`}
        >
          {t("voice.voiceNoteLabel")}
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleTogglePlay()}
          disabled={loading}
          aria-label={
            playing ? t("voice.pauseVoiceNote") : t("voice.playVoiceNote")
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition focus:outline-none focus:ring-2 focus:ring-offset-1 ${
            isDark
              ? "border border-[#7FFFD4]/70 bg-white/20 text-white hover:bg-white/30 focus:ring-[#5CE1E6]"
              : "border border-[#7FFFD4] bg-[#1E262C] text-white hover:bg-[#141A1E] focus:ring-[#5CE1E6]"
          } disabled:opacity-60`}
        >
          {loading ? (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          ) : playing ? (
            <Pause size={16} aria-hidden="true" />
          ) : (
            <Play size={16} className="ml-0.5" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="relative flex items-center">
            <input
              type="range"
              min={0}
              max={effectiveTotal}
              step={0.1}
              value={Math.min(currentTimeSec, effectiveTotal)}
              onChange={handleSeek}
              aria-label={t("voice.seekVoiceNote")}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-transparent accent-[#5CE1E6]"
              style={{
                background: isDark
                  ? `linear-gradient(to right, #7FFFD4 ${progressPct}%, rgba(255,255,255,0.28) ${progressPct}%)`
                  : `linear-gradient(to right, #1E262C ${progressPct}%, rgba(30,38,44,0.2) ${progressPct}%)`,
              }}
            />
          </div>

          <div
            className={`mt-1 flex items-center justify-between text-[11px] tabular-nums ${
              isDark ? "text-white/80" : "text-[#495863]"
            }`}
          >
            <span>{formatAudioDuration(currentTimeSec * 1000)}</span>
            <span>
              {formatAudioDuration(
                totalDurationSec > 0 ? totalDurationSec * 1000 : durationMs,
              )}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-red-600">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            <RotateCcw size={11} aria-hidden="true" />
            {t("voice.retry")}
          </button>
        </div>
      )}

      <audio
        ref={audioRef}
        preload="none"
        onTimeUpdate={() => {
          const audio = audioRef.current;
          if (audio) {
            setCurrentTimeSec(audio.currentTime);
          }
        }}
        onLoadedMetadata={() => {
          const audio = audioRef.current;
          if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
            setTotalDurationSec(audio.duration);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setCurrentTimeSec(0);
        }}
        onPause={() => setPlaying(false)}
        onError={() => void handleAudioError()}
      />
    </div>
  );
}
