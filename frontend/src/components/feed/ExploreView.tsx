import { useMemo, useState } from "react";
import { Heart, Play, Search, X } from "lucide-react";
import { FEED_CATEGORIES, formatCompactCount } from "../../data/feedVideos";
import type { FeedCategory, FeedVideo } from "../../types/feed";
import SponsoredAdBanner from "../ads/SponsoredAdBanner";

interface ExploreViewProps {
  videos: FeedVideo[];
  likedIds: Set<string>;
  onSelectVideo: (videoId: string) => void;
}

export default function ExploreView({
  videos,
  likedIds,
  onSelectVideo,
}: ExploreViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<FeedCategory | "all">("all");
  const [query, setQuery] = useState("");

  const filteredVideos = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return videos.filter((video) => {
      const matchesCategory =
        selectedCategory === "all" || video.category === selectedCategory;
      if (!matchesCategory) return false;

      if (!normalizedQuery) return true;

      return (
        video.title.toLowerCase().includes(normalizedQuery) ||
        video.caption.toLowerCase().includes(normalizedQuery) ||
        video.hashtags.some((tag) => tag.toLowerCase().includes(normalizedQuery))
      );
    });
  }, [videos, selectedCategory, query]);

  return (
    <div className="h-full overflow-y-auto bg-[#0B0B0F] px-4 pb-8 pt-16 text-white sm:px-6 lg:pt-6">
      <div className="mx-auto max-w-5xl">
        {/* Search bar */}
        <div className="relative">
          <Search
            size={18}
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search recipes, travel spots, comedy, fits..."
            aria-label="Search videos"
            className="w-full rounded-2xl border border-white/10 bg-[#16161D] py-3 pl-11 pr-10 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-white/30"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Category chips */}
        <div className="no-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-1">
          {FEED_CATEGORIES.map((category) => {
            const active = selectedCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => setSelectedCategory(category.id)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-white text-black"
                    : "border border-white/10 bg-[#16161D] text-zinc-300 hover:bg-white/10"
                }`}
              >
                {category.label}
              </button>
            );
          })}
        </div>

        <SponsoredAdBanner
          placement="public_video_feed"
          variant="dark"
          className="mt-4"
        />

        {/* Discovery grid */}
        {filteredVideos.length === 0 ? (
          <div className="mt-16 rounded-3xl border border-white/10 bg-[#13131A] p-10 text-center">
            <p className="text-base font-semibold text-white">No matching clips found</p>
            <p className="mt-1 text-sm text-zinc-400">
              Try another keyword or switch back to All categories.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {filteredVideos.map((video) => {
              const isLiked = likedIds.has(video.id);

              return (
                <button
                  key={video.id}
                  type="button"
                  onClick={() => onSelectVideo(video.id)}
                  className="group relative flex aspect-[9/14] flex-col justify-between overflow-hidden rounded-2xl border border-white/10 p-3 text-left transition hover:scale-[1.01] hover:border-white/25"
                  style={{
                    background: `linear-gradient(155deg, ${video.gradientVia} 0%, ${video.gradientFrom} 55%, ${video.gradientTo} 100%)`,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-sm">
                      {video.category}
                    </span>
                    <span className="flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
                      <Play size={10} className="fill-white" />
                      {formatCompactCount(video.viewsCount)}
                    </span>
                  </div>

                  <div className="my-auto py-3">
                    <p className="line-clamp-3 text-sm font-bold leading-snug text-white drop-shadow">
                      {video.title}
                    </p>
                  </div>

                  <div className="flex items-center justify-end gap-2 text-xs text-white/90">
                    <span className="flex shrink-0 items-center gap-1 text-[11px]">
                      <Heart
                        size={12}
                        className={isLiked ? "fill-[#FE2C55] text-[#FE2C55]" : ""}
                      />
                      {formatCompactCount(video.likesCount + (isLiked ? 1 : 0))}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
