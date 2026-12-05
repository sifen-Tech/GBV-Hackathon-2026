import { useState } from "react";
import { Bookmark, Check, Link2, MessageSquare, Share2, X } from "lucide-react";
import type { FeedVideo } from "../../types/feed";

interface ShareSheetProps {
  video: FeedVideo | null;
  isSaved: boolean;
  onClose: () => void;
  onToggleSave: (videoId: string) => void;
  onShareCompleted: (videoId: string) => void;
}

const SHARE_CHANNELS = [
  { id: "messages", label: "Messages", bg: "bg-emerald-500" },
  { id: "chat", label: "Direct Chat", bg: "bg-sky-500" },
  { id: "story", label: "Add to Story", bg: "bg-amber-500" },
  { id: "more", label: "More Apps", bg: "bg-zinc-600" },
];

export default function ShareSheet({
  video,
  isSaved,
  onClose,
  onToggleSave,
  onShareCompleted,
}: ShareSheetProps) {
  const [copied, setCopied] = useState(false);

  if (!video) return null;

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}/?clip=${video.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      /* Clipboard permission may be restricted; still confirm locally */
    }
    setCopied(true);
    onShareCompleted(video.id);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs md:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Share video"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#16161C] p-5 text-white shadow-2xl md:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Share to</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share sheet"
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-4 gap-3">
          <button
            type="button"
            onClick={handleCopyLink}
            className="flex flex-col items-center gap-2 text-center"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20">
              {copied ? <Check size={20} className="text-emerald-400" /> : <Link2 size={20} />}
            </span>
            <span className="text-xs text-zinc-300">
              {copied ? "Copied" : "Copy link"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleSave(video.id);
              onClose();
            }}
            className="flex flex-col items-center gap-2 text-center"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20">
              <Bookmark
                size={20}
                className={isSaved ? "fill-amber-400 text-amber-400" : ""}
              />
            </span>
            <span className="text-xs text-zinc-300">
              {isSaved ? "Saved" : "Save"}
            </span>
          </button>

          {SHARE_CHANNELS.slice(0, 2).map((channel) => (
            <button
              key={channel.id}
              type="button"
              onClick={() => {
                onShareCompleted(video.id);
                onClose();
              }}
              className="flex flex-col items-center gap-2 text-center"
            >
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-full ${channel.bg} text-white transition hover:opacity-90`}
              >
                {channel.id === "messages" ? (
                  <MessageSquare size={20} />
                ) : (
                  <Share2 size={20} />
                )}
              </span>
              <span className="text-xs text-zinc-300">{channel.label}</span>
            </button>
          ))}
        </div>

        <p className="mt-5 truncate rounded-xl bg-white/5 px-3 py-2 text-xs text-zinc-400">
          {video.title}
        </p>
      </div>
    </div>
  );
}
