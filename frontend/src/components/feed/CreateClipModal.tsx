import { useState } from "react";
import { Film, X } from "lucide-react";
import { FEED_CATEGORIES } from "../../data/feedVideos";
import type { FeedCategory } from "../../types/feed";

interface CreateClipModalProps {
  open: boolean;
  onClose: () => void;
  onCreateClip: (input: {
    title: string;
    caption: string;
    category: FeedCategory;
    location: string;
  }) => void;
}

const SELECTABLE_CATEGORIES = FEED_CATEGORIES.filter(
  (c): c is { id: FeedCategory; label: string } => c.id !== "all",
);

export default function CreateClipModal({
  open,
  onClose,
  onCreateClip,
}: CreateClipModalProps) {
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState<FeedCategory>("daily");
  const [location, setLocation] = useState("");

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    onCreateClip({
      title: title.trim(),
      caption: caption.trim() || title.trim(),
      category,
      location: location.trim(),
    });

    setTitle("");
    setCaption("");
    setLocation("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs md:items-center"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Create clip"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#15151C] p-6 text-white shadow-2xl md:rounded-3xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FE2C55] text-white">
              <Film size={18} />
            </span>
            <h2 className="text-base font-bold">New short clip</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close composer"
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-400">
              Clip title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Afternoon buna & pastry stop"
              maxLength={80}
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-[#FE2C55]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-400">
              Category
            </label>
            <div className="flex flex-wrap gap-2">
              {SELECTABLE_CATEGORIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    category === item.id
                      ? "bg-white text-black"
                      : "bg-white/10 text-zinc-300 hover:bg-white/15"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-400">
              Caption
            </label>
            <textarea
              rows={2}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Describe your clip..."
              maxLength={180}
              className="w-full resize-none rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-[#FE2C55]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-zinc-400">
              Location (optional)
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Bole, Addis Ababa"
              maxLength={50}
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-[#FE2C55]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim()}
              className="rounded-xl bg-[#FE2C55] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#e5264c] disabled:opacity-40"
            >
              Post clip
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
