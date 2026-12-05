import type {
  FeedCategory,
  SocialActivityItem,
} from "../types/feed";

export const FEED_CATEGORIES: { id: FeedCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "food", label: "Food" },
  { id: "travel", label: "Travel" },
  { id: "comedy", label: "Comedy" },
  { id: "education", label: "Education" },
  { id: "sports", label: "Sports" },
  { id: "fashion", label: "Fashion" },
  { id: "daily", label: "Daily Life" },
];

export const INITIAL_ACTIVITY: SocialActivityItem[] = [
  {
    id: "act-1",
    type: "like",
    actorHandle: "kalkidan.kitchen",
    actorInitials: "KK",
    actorBg: "from-amber-500 to-rose-500",
    message: "liked your Kora video",
    timeAgo: "18m",
    videoId: "vid-1",
  },
  {
    id: "act-3",
    type: "follow",
    actorHandle: "marta.atelier",
    actorInitials: "MA",
    actorBg: "from-rose-400 to-purple-600",
    message: "posted a new Lookbook clip in Fashion",
    timeAgo: "3h",
    videoId: "vid-4",
  },
];

export function formatCompactCount(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(/\.0$/, "")}K`;
  }
  return String(value);
}
