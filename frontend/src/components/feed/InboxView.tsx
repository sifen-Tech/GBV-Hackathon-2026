import { Heart, Sparkles } from "lucide-react";
import type { SocialActivityItem } from "../../types/feed";

interface InboxViewProps {
  items: SocialActivityItem[];
  onOpenVideo: (videoId: string) => void;
}

export default function InboxView({ items, onOpenVideo }: InboxViewProps) {
  return (
    <div className="h-full overflow-y-auto bg-[#0B0B0F] px-4 pb-8 pt-6 text-white sm:px-6">
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <h1 className="text-lg font-bold">Activity</h1>
          <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-zinc-300">
            All updates
          </span>
        </div>

        <div className="mt-4 divide-y divide-white/5">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => item.videoId && onOpenVideo(item.videoId)}
              className="flex w-full items-center gap-3.5 rounded-xl px-2 py-3.5 text-left transition hover:bg-white/5"
            >
              <div
                className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${item.actorBg} text-xs font-bold text-white`}
              >
                {item.actorInitials}
                <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#0B0B0F] bg-[#1D1D26]">
                  {item.type === "like" ? (
                    <Heart size={10} className="fill-[#FE2C55] text-[#FE2C55]" />
                  ) : (
                    <Sparkles size={10} className="text-amber-400" />
                  )}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-sm leading-snug text-zinc-200">
                  <span className="font-semibold text-white">@{item.actorHandle}</span>{" "}
                  {item.message}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500">{item.timeAgo}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
