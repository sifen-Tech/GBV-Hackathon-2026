import { Compass, Film, Home, MessageSquare } from "lucide-react";
import type { BottomNavTab, TopFeedTab } from "../../types/feed";

interface FeedNavProps {
  activeBottomTab: BottomNavTab;
  activeTopTab: TopFeedTab;
  onSelectBottomTab: (tab: BottomNavTab) => void;
  onSelectTopTab: (tab: TopFeedTab) => void;
}

export default function FeedNav({
  activeBottomTab,
  activeTopTab,
  onSelectBottomTab,
  onSelectTopTab,
}: FeedNavProps) {
  return (
    <>
      {/* Desktop left navigation rail */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-white/[0.07] lg:bg-[#101014] lg:px-5 lg:py-7"
      >
        <div>
          <button
            type="button"
            onClick={() => {
              onSelectBottomTab("home");
              onSelectTopTab("for-you");
            }}
            className="flex items-center gap-3 px-3 py-1 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#FE2C55] to-[#FF6B4A] text-white shadow-lg shadow-[#FE2C55]/20">
              <Film size={20} strokeWidth={2.2} />
            </span>
            <span             className="text-[22px] font-extrabold tracking-tight text-white">
              Kora
            </span>
          </button>

          <nav className="mt-10 space-y-2">
            <button
              type="button"
              onClick={() => {
                onSelectBottomTab("home");
                onSelectTopTab("for-you");
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                activeBottomTab === "home" && activeTopTab === "for-you"
                  ? "bg-[#FE2C55]/10 text-[#FF647D] ring-1 ring-inset ring-[#FE2C55]/15"
                  : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Home size={20} />
              <span>For You</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectBottomTab("explore");
                onSelectTopTab("explore");
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                activeBottomTab === "explore"
                  ? "bg-[#FE2C55]/10 text-[#FF647D] ring-1 ring-inset ring-[#FE2C55]/15"
                  : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Compass size={20} />
              <span>Explore</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectBottomTab("inbox")}
              className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                activeBottomTab === "inbox"
                  ? "bg-[#FE2C55]/10 text-[#FF647D] ring-1 ring-inset ring-[#FE2C55]/15"
                  : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <MessageSquare size={20} />
              <span>Activity</span>
            </button>

          </nav>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs text-zinc-400">
          <p className="font-semibold text-zinc-200">Keyboard shortcuts</p>
          <p className="mt-1 leading-relaxed">
            Use ↑ / ↓ arrows to switch clips, Space to pause.
          </p>
        </div>
      </aside>

      {/* Mobile & tablet standard social bottom navigation */}
      <nav
        aria-label="Bottom navigation"
        className="z-40 flex h-[calc(4.25rem+env(safe-area-inset-bottom))] shrink-0 items-center justify-around border-t border-white/[0.08] bg-[#101014]/95 px-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_32px_rgba(0,0,0,0.22)] backdrop-blur-xl lg:hidden"
      >
        <button
          type="button"
          onClick={() => {
            onSelectBottomTab("home");
            if (activeTopTab === "explore") onSelectTopTab("for-you");
          }}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium transition ${
            activeBottomTab === "home" ? "text-white" : "text-zinc-500 hover:text-zinc-200"
          }`}
        >
          <Home size={21} strokeWidth={activeBottomTab === "home" ? 2.5 : 1.9} />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectBottomTab("explore");
            onSelectTopTab("explore");
          }}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium transition ${
            activeBottomTab === "explore" ? "text-white" : "text-zinc-500 hover:text-zinc-200"
          }`}
        >
          <Compass size={21} strokeWidth={activeBottomTab === "explore" ? 2.5 : 1.9} />
          <span>Explore</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectBottomTab("inbox")}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium transition ${
            activeBottomTab === "inbox" ? "text-white" : "text-zinc-500 hover:text-zinc-200"
          }`}
        >
          <MessageSquare size={21} strokeWidth={activeBottomTab === "inbox" ? 2.5 : 1.9} />
          <span>Inbox</span>
        </button>

      </nav>
    </>
  );
}
