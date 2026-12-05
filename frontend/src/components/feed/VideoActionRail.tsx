import { useEffect, useRef, useState } from "react";
import { Bookmark, Heart, MoreVertical, Share2, ShieldCheck } from "lucide-react";
import { formatCompactCount } from "../../data/feedVideos";
import type { FeedVideo } from "../../types/feed";

interface VideoActionRailProps {
  video: FeedVideo;
  isLiked: boolean;
  isSaved: boolean;
  isActive?: boolean;
  onToggleLike: () => void;
  onToggleSave: () => void;
  onOpenShare: () => void;
  onOpenSafeLink?: () => void;
}

export default function VideoActionRail({
  video,
  isLiked,
  isSaved,
  isActive = true,
  onToggleLike,
  onToggleSave,
  onOpenShare,
  onOpenSafeLink,
}: VideoActionRailProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const displayLikes = video.likesCount + (isLiked ? 1 : 0);
  const displaySaves = video.bookmarksCount + (isSaved ? 1 : 0);

  useEffect(() => {
    if (!isActive) {
      setMenuOpen(false);
    }
  }, [isActive, video.id]);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="z-20 flex flex-col items-center gap-4 text-white"
    >
      {/* Like */}
      <button
        type="button"
        onClick={onToggleLike}
        aria-label={isLiked ? "Unlike video" : "Like video"}
        aria-pressed={isLiked}
        className="group flex flex-col items-center gap-1"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm transition group-active:scale-90">
          <Heart
            size={26}
            className={`transition-transform duration-200 ${
              isLiked
                ? "scale-110 fill-[#FE2C55] text-[#FE2C55]"
                : "text-white group-hover:scale-105"
            }`}
          />
        </span>
        <span className="text-xs font-semibold drop-shadow">
          {formatCompactCount(displayLikes)}
        </span>
      </button>

      {/* Save / Bookmark */}
      <button
        type="button"
        onClick={onToggleSave}
        aria-label={isSaved ? "Remove bookmark" : "Bookmark video"}
        aria-pressed={isSaved}
        className="group flex flex-col items-center gap-1"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm transition group-active:scale-90">
          <Bookmark
            size={24}
            className={`transition ${
              isSaved ? "fill-amber-400 text-amber-400" : "text-white group-hover:scale-105"
            }`}
          />
        </span>
        <span className="text-xs font-semibold drop-shadow">
          {formatCompactCount(displaySaves)}
        </span>
      </button>

      {/* Share */}
      <button
        type="button"
        onClick={onOpenShare}
        aria-label="Share video"
        className="group flex flex-col items-center gap-1"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm transition group-active:scale-90">
          <Share2 size={24} className="text-white transition group-hover:scale-105" />
        </span>
        <span className="text-xs font-semibold drop-shadow">
          {formatCompactCount(video.sharesCount)}
        </span>
      </button>

      {/* Three-dot video action menu */}
      <div ref={menuContainerRef} className="relative">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="More video actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="group flex flex-col items-center gap-1 focus-visible:outline-none"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm transition group-hover:bg-black/50 group-focus-visible:ring-2 group-focus-visible:ring-[#FE2C55] group-active:scale-90">
            <MoreVertical size={22} className="text-white transition group-hover:scale-105" />
          </span>
        </button>

        {menuOpen && (
          <div
            role="menu"
            aria-label="Video actions"
            className="absolute bottom-full right-0 z-50 mb-2 w-48 overflow-hidden rounded-2xl border border-white/15 bg-[#16161C]/95 p-1.5 text-left text-white shadow-2xl backdrop-blur-xl"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onToggleSave();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <Bookmark
                size={15}
                className={isSaved ? "fill-amber-400 text-amber-400" : "text-zinc-300"}
                aria-hidden="true"
              />
              <span>{isSaved ? "Remove bookmark" : "Bookmark video"}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenShare();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white focus-visible:bg-white/10 focus-visible:outline-none"
            >
              <Share2 size={15} className="text-zinc-300" aria-hidden="true" />
              <span>Share video</span>
            </button>
            <div className="my-1 border-t border-white/10" role="separator" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                onOpenSafeLink?.();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/15 hover:text-emerald-200 focus-visible:bg-emerald-500/15 focus-visible:outline-none"
            >
              <ShieldCheck size={15} className="shrink-0 text-emerald-400" aria-hidden="true" />
              <span>SafeLink</span>
            </button>
          </div>
        )}
      </div>

      {/* Spinning audio disc */}
      <div
        title={video.audioTitle}
        className="animate-kora-disc mt-1 flex h-10 w-10 items-center justify-center rounded-full border-4 border-zinc-800 bg-gradient-to-tr from-zinc-900 via-zinc-700 to-zinc-900 shadow-lg"
      >
        <div className="h-4 w-4 rounded-full" style={{ backgroundColor: video.accentColor }} />
      </div>
    </div>
  );
}
