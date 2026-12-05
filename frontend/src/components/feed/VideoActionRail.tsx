import { Bookmark, Heart, Share2 } from "lucide-react";
import { formatCompactCount } from "../../data/feedVideos";
import type { FeedVideo } from "../../types/feed";

interface VideoActionRailProps {
  video: FeedVideo;
  isLiked: boolean;
  isSaved: boolean;
  onToggleLike: () => void;
  onToggleSave: () => void;
  onOpenShare: () => void;
}

export default function VideoActionRail({
  video,
  isLiked,
  isSaved,
  onToggleLike,
  onToggleSave,
  onOpenShare,
}: VideoActionRailProps) {
  const displayLikes = video.likesCount + (isLiked ? 1 : 0);
  const displaySaves = video.bookmarksCount + (isSaved ? 1 : 0);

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
