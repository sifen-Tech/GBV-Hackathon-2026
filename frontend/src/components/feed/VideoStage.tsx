import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Heart, MapPin, Music2, Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { FeedVideo } from "../../types/feed";
import { syncVideoAudio, toggleVideoAudio } from "./videoAudio";
import { classifyVideoPlayError } from "./videoPlayback";

interface HeartBurst {
  id: number;
  x: number;
  y: number;
}

interface VideoStageProps {
  video: FeedVideo;
  isActive: boolean;
  isMuted: boolean;
  isLiked: boolean;
  onToggleMute: () => void;
  onDoubleTapLike: () => void;
}

const CATEGORY_LABELS: Record<FeedVideo["category"], string> = {
  food: "Food",
  travel: "Travel",
  comedy: "Comedy",
  education: "Education",
  sports: "Sports",
  fashion: "Fashion",
  daily: "Daily Life",
};

export default function VideoStage({
  video,
  isActive,
  isMuted,
  isLiked,
  onToggleMute,
  onDoubleTapLike,
}: VideoStageProps) {
  const [isPlaying, setIsPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [bursts, setBursts] = useState<HeartBurst[]>([]);
  const [showPlayPulse, setShowPlayPulse] = useState<"play" | "pause" | null>(null);

  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setVideoFailed(false);
  }, [video.id, video.videoUrl]);

  useEffect(() => {
    if (!isActive) {
      setIsPlaying(true);
      setElapsed(0);
      return;
    }
    setIsPlaying(true);
  }, [isActive, video.id]);

  useLayoutEffect(() => {
    const element = videoRef.current;
    if (element) {
      syncVideoAudio(element, isActive, isMuted);
    }
  }, [isActive, isMuted, video.videoUrl, retryCount]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || videoFailed || !video.videoUrl) return;
    if (!isActive) {
      el.pause();
    } else if (isPlaying) {
      void el.play().catch((error: unknown) => {
        const action = classifyVideoPlayError(error);
        if (action === "ignore") {
          return;
        }
        if (action === "pause") {
          setIsPlaying(false);
          return;
        }
        setVideoFailed(true);
        setIsPlaying(false);
      });
    } else {
      el.pause();
    }
  }, [isActive, isPlaying, video.videoUrl, videoFailed, retryCount]);

  useEffect(() => {
    if (!isActive || !isPlaying) return;

    const tickMs = 100;
    const timer = window.setInterval(() => {
      setElapsed((prev) => {
        const next = prev + tickMs / 1000;
        return next >= video.durationSec ? 0 : next;
      });
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [isActive, isPlaying, video.durationSec]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }
    };
  }, []);

  const progressPct = Math.min(100, (elapsed / video.durationSec) * 100);
  const activeLineIndex = Math.min(
    video.sceneLines.length - 1,
    Math.floor((elapsed / video.durationSec) * video.sceneLines.length),
  );

  const triggerPlayPulse = (nextState: "play" | "pause") => {
    setShowPlayPulse(nextState);
    window.setTimeout(() => setShowPlayPulse(null), 550);
  };

  const handleStageClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now();
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (now - lastTapRef.current < 260) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = 0;

      const burstId = now;
      setBursts((prev) => [...prev, { id: burstId, x, y }]);
      window.setTimeout(() => {
        setBursts((prev) => prev.filter((item) => item.id !== burstId));
      }, 900);

      if (!isLiked) {
        onDoubleTapLike();
      }
      return;
    }

    lastTapRef.current = now;
    singleTapTimerRef.current = window.setTimeout(() => {
      setIsPlaying((prev) => {
        const next = !prev;
        triggerPlayPulse(next ? "play" : "pause");
        return next;
      });
      singleTapTimerRef.current = null;
    }, 220);
  };

  const formatTime = (sec: number) => {
    const whole = Math.floor(sec);
    return `0:${String(whole).padStart(2, "0")}`;
  };

  const retryPlayback = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setElapsed(0);
    setVideoFailed(false);
    setIsPlaying(true);
    setRetryCount((prev) => prev + 1);
  };

  return (
    <div
      onClick={handleStageClick}
      className="relative h-full w-full cursor-pointer select-none overflow-hidden bg-black"
      style={{
        background: `radial-gradient(circle at 20% 20%, ${video.gradientVia} 0%, ${video.gradientFrom} 48%, ${video.gradientTo} 100%)`,
      }}
    >
      {/* Uploaded videos must not silently fall back to the simulated scene. */}
      {video.videoUrl && !videoFailed && (
        <video
          key={`${video.id}-${retryCount}`}
          ref={videoRef}
          src={video.videoUrl}
          preload={isActive ? "auto" : "metadata"}
          loop
          playsInline
          muted={!isActive || isMuted}
          onError={() => {
            setVideoFailed(true);
            setIsPlaying(false);
          }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}

      {video.videoUrl && videoFailed && (
        <div
          role="alert"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/90 px-6 text-center"
        >
          <p className="text-sm font-semibold text-white">
            This video could not be played.
          </p>
          <button
            type="button"
            onClick={retryPlayback}
            className="rounded-full bg-[#FE2C55] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#e5264c]"
          >
            Retry video
          </button>
        </div>
      )}

      {!video.videoUrl && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="animate-kora-float absolute -left-16 top-16 h-72 w-72 rounded-full opacity-35 blur-3xl"
            style={{ backgroundColor: video.accentColor }}
          />
          <div
            className="animate-kora-float absolute -right-12 bottom-32 h-80 w-80 rounded-full opacity-25 blur-3xl"
            style={{
              backgroundColor: video.gradientVia,
              animationDelay: "-3.2s",
            }}
          />
          <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.06)_1px,transparent_1px)] [background-size:22px_22px] opacity-35" />
        </div>
      )}

      {!video.videoUrl && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 pb-20 pt-16">
          <div className="w-full max-w-[300px] rounded-3xl border border-white/15 bg-black/25 p-5 text-center shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.16em] text-white/75">
              <span>{CATEGORY_LABELS[video.category]}</span>
              <span>
                {formatTime(elapsed)} / {formatTime(video.durationSec)}
              </span>
            </div>

          <h2 className="mt-3 text-lg font-bold leading-snug text-white">
            {video.title}
          </h2>

          {/* Animated beat indicator */}
          <div className="mt-4 space-y-2 text-left">
            {video.sceneLines.map((line, idx) => {
              const current = idx === activeLineIndex;
              return (
                <div
                  key={line}
                  className={`rounded-xl px-3 py-2 text-xs transition-all duration-300 ${
                    current
                      ? "bg-white/20 font-semibold text-white shadow-sm"
                      : "bg-white/5 text-white/55"
                  }`}
                >
                  {line}
                </div>
              );
            })}
          </div>

          {/* Subtle animated audio visualizer bars */}
          <div className="mt-4 flex items-end justify-center gap-1.5 h-5">
            {[0.4, 0.9, 0.6, 1, 0.5, 0.85, 0.45].map((height, i) => (
              <span
                key={i}
                className="w-1 rounded-full transition-all duration-300"
                style={{
                  height:
                    isActive && isPlaying
                      ? `${Math.max(25, ((elapsed * 10 + i * 2) % 10) * 10 * height)}%`
                      : "25%",
                  backgroundColor: video.accentColor,
                }}
              />
            ))}
            </div>
          </div>
        </div>
        )}

      {/* Bottom & top readability scrims */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 via-black/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

      {video.videoUrl && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            if (videoRef.current) {
              toggleVideoAudio(videoRef.current, isActive, isMuted, onToggleMute);
            }
          }}
          aria-label={isMuted ? "Unmute video" : "Mute video"}
          aria-pressed={!isMuted}
          disabled={!isActive || videoFailed}
          className="absolute right-4 top-[calc(env(safe-area-inset-top)+4.75rem)] z-50 flex h-12 w-12 touch-manipulation items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-lg shadow-black/30 ring-1 ring-white/10 backdrop-blur-xl transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FE2C55] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 md:right-5 md:top-5"
        >
          {isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
      )}

      {/* Center pause/play indicator */}
      {(!isPlaying || showPlayPulse) && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm">
            {showPlayPulse === "play" ? (
              <Play size={28} className="ml-0.5 fill-white" />
            ) : !isPlaying ? (
              <Play size={28} className="ml-0.5 fill-white" />
            ) : (
              <Pause size={28} className="fill-white" />
            )}
          </div>
        </div>
      )}

      {/* Double-tap heart burst animations */}
      {bursts.map((burst) => (
        <div
          key={burst.id}
          className="animate-kora-heart-burst pointer-events-none absolute z-30"
          style={{ left: burst.x, top: burst.y }}
        >
          <Heart size={76} className="fill-[#FE2C55] text-[#FE2C55] drop-shadow-lg" />
        </div>
      ))}

      {/* Bottom-left metadata overlay */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-4 right-20 z-20 space-y-2 text-white"
      >
        {video.location && (
          <div className="inline-flex items-center gap-1 rounded-md bg-black/40 px-2 py-0.5 text-[11px] font-medium text-white/90 backdrop-blur-sm">
            <MapPin size={12} className="text-emerald-400" />
            <span>{video.location}</span>
          </div>
        )}

        <p className="line-clamp-2 text-sm leading-snug text-white/95">
          {video.caption}{" "}
          <span className="font-semibold text-white">
            {video.hashtags.map((tag) => `#${tag}`).join(" ")}
          </span>
        </p>

        <div className="flex items-center gap-2 overflow-hidden pt-0.5 text-xs font-medium text-white/90">
          <Music2 size={13} className="shrink-0" />
          <div className="w-48 overflow-hidden whitespace-nowrap">
            <div className="animate-kora-marquee inline-flex gap-8">
              <span>{video.audioTitle}</span>
              <span aria-hidden="true">{video.audioTitle}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom playback progress bar */}
      <div
        onClick={(e) => {
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          setElapsed(ratio * video.durationSec);
        }}
        className="absolute inset-x-0 bottom-0 z-30 h-1.5 cursor-pointer bg-white/20"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={video.durationSec}
        aria-valuenow={Math.round(elapsed)}
        aria-label="Video playback progress"
      >
        <div
          className="h-full bg-white transition-[width] duration-100"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
