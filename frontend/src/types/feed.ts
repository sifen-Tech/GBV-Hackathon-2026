export type FeedCategory =
  | "food"
  | "travel"
  | "comedy"
  | "education"
  | "sports"
  | "fashion"
  | "daily";

export type TopFeedTab = "for-you" | "explore";

export type BottomNavTab = "home" | "explore" | "inbox";

export interface FeedVideo {
  id: string;
  category: FeedCategory;
  title: string;
  caption: string;
  hashtags: string[];
  audioTitle: string;
  durationSec: number;
  sceneLines: string[];
  gradientFrom: string;
  gradientVia: string;
  gradientTo: string;
  accentColor: string;
  location?: string;
  videoUrl?: string;
  likesCount: number;
  sharesCount: number;
  bookmarksCount: number;
  viewsCount: number;
}

export interface SocialActivityItem {
  id: string;
  type: "like" | "follow";
  actorHandle: string;
  actorInitials: string;
  actorBg: string;
  message: string;
  timeAgo: string;
  videoId?: string;
}
