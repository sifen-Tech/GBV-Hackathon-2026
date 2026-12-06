import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  Film,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import ExploreView from "../components/feed/ExploreView";
import FeedNav from "../components/feed/FeedNav";
import InboxView from "../components/feed/InboxView";
import ShareSheet from "../components/feed/ShareSheet";
import VideoActionRail from "../components/feed/VideoActionRail";
import VideoStage from "../components/feed/VideoStage";
import {
  getPublicKoraVideoUrl,
  getPublishedKoraVideos,
} from "../api/koraVideoApi";
import { INITIAL_ACTIVITY } from "../data/feedVideos";
import type {
  BottomNavTab,
  FeedCategory,
  FeedVideo,
  TopFeedTab,
} from "../types/feed";
import {
  loadActionSequence,
  matchesActionSequence,
  type ActionSequenceAction,
  type ActionSequenceVerifier,
} from "../utils/discreetAccessSequence";

interface ActionSequenceProgressStep {
  action: ActionSequenceAction;
  timestamp: number;
}

const CATEGORY_GRADIENTS: Record<
  FeedCategory,
  { from: string; via: string; to: string; accent: string }
> = {
  food: { from: "#3B1518", via: "#9A3412", to: "#181014", accent: "#FB923C" },
  travel: { from: "#0F2438", via: "#1D4ED8", to: "#090D16", accent: "#38BDF8" },
  comedy: { from: "#281136", via: "#7E22CE", to: "#110B1C", accent: "#F472B6" },
  education: { from: "#15193B", via: "#3730A3", to: "#0B0D18", accent: "#22D3EE" },
  sports: { from: "#2F150E", via: "#B91C1C", to: "#110B0B", accent: "#F97316" },
  fashion: { from: "#2B1422", via: "#9D174D", to: "#120B12", accent: "#FB7185" },
  daily: { from: "#10282A", via: "#0F766E", to: "#0A1014", accent: "#2DD4BF" },
};

interface PublicFeedPageProps {
  initialBottomTab?: BottomNavTab;
  initialTopTab?: TopFeedTab;
}

export default function PublicFeedPage({
  initialBottomTab = "home",
  initialTopTab = "for-you",
}: PublicFeedPageProps) {
  const navigate = useNavigate();
  const [videos, setVideos] = useState<FeedVideo[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState("");

  const [activeBottomTab, setActiveBottomTab] = useState<BottomNavTab>(initialBottomTab);
  const [activeTopTab, setActiveTopTab] = useState<TopFeedTab>(initialTopTab);
  const [activeVideoIndex, setActiveVideoIndex] = useState(0);

  useEffect(() => {
    setActiveBottomTab(initialBottomTab);
  }, [initialBottomTab]);

  useEffect(() => {
    setActiveTopTab(initialTopTab);
  }, [initialTopTab]);
  const [isMuted, setIsMuted] = useState(true);

  const [likedIds, setLikedIds] = useState<Set<string>>(() => new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(() => new Set());
  const [actionSequenceVerifier, setActionSequenceVerifier] =
    useState<ActionSequenceVerifier | null>(null);

  const [shareVideoId, setShareVideoId] = useState<string | null>(null);
  const [pendingScrollVideoId, setPendingScrollVideoId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const activeVideoIndexRef = useRef(0);
  const actionSequenceProgressRef = useRef<ActionSequenceProgressStep[]>([]);
  const sequenceCheckIdRef = useRef(0);
  const shareVideoIdRef = useRef<string | null>(null);
  const pendingSequenceNavigationRef = useRef(false);
  const sequenceNavigationTimerRef = useRef<number | null>(null);

  const resetActionSequenceProgress = useCallback(() => {
    actionSequenceProgressRef.current = [];
    sequenceCheckIdRef.current += 1;
    pendingSequenceNavigationRef.current = false;
    if (sequenceNavigationTimerRef.current !== null) {
      window.clearTimeout(sequenceNavigationTimerRef.current);
      sequenceNavigationTimerRef.current = null;
    }
  }, []);

  const openContinuePage = useCallback(() => {
    navigate("/continue", {
      state: { sequenceComplete: true },
    });
  }, [navigate]);

  const recordSequenceAction = useCallback(
    (action: ActionSequenceAction) => {
      if (
        !actionSequenceVerifier ||
        activeBottomTab !== "home" ||
        activeTopTab === "explore"
      ) {
        resetActionSequenceProgress();
        return;
      }

      if (sequenceNavigationTimerRef.current !== null) {
        window.clearTimeout(sequenceNavigationTimerRef.current);
        sequenceNavigationTimerRef.current = null;
      }

      const now = Date.now();
      const checkId = ++sequenceCheckIdRef.current;
      const recentProgress = actionSequenceProgressRef.current.filter(
        (step) => now - step.timestamp <= 6_000,
      );
      recentProgress.push({ action, timestamp: now });
      while (recentProgress.length > actionSequenceVerifier.length) {
        recentProgress.shift();
      }
      actionSequenceProgressRef.current = recentProgress;

      if (
        recentProgress.length !== actionSequenceVerifier.length ||
        new Set(recentProgress.map((step) => step.action)).size !==
          actionSequenceVerifier.length
      ) {
        return;
      }

      const candidate = recentProgress.map((step) => step.action);
      void matchesActionSequence(actionSequenceVerifier, candidate)
        .then((matched) => {
          if (!matched || checkId !== sequenceCheckIdRef.current) return;

          resetActionSequenceProgress();
          if (shareVideoIdRef.current !== null) {
            pendingSequenceNavigationRef.current = true;
            return;
          }

          if (action === "share") {
            openContinuePage();
            return;
          }

          sequenceNavigationTimerRef.current = window.setTimeout(
            openContinuePage,
            400,
          );
        })
        .catch((error: unknown) => {
          if (checkId === sequenceCheckIdRef.current) {
            console.error("Unable to check Kora preferences:", error);
            resetActionSequenceProgress();
          }
        });
    },
    [
      actionSequenceVerifier,
      activeBottomTab,
      activeTopTab,
      openContinuePage,
      resetActionSequenceProgress,
    ],
  );

  useEffect(() => {
    let active = true;
    void loadActionSequence().then(({ verifier, error }) => {
      if (!active) return;
      setActionSequenceVerifier(verifier);
      if (error) console.error("Unable to load Kora preferences:", error);
    });
    return () => {
      active = false;
      resetActionSequenceProgress();
    };
  }, [resetActionSequenceProgress]);

  useEffect(() => {
    const resetWhenUnavailable = () => resetActionSequenceProgress();
    const resetWhenHidden = () => {
      if (document.visibilityState !== "visible") {
        resetActionSequenceProgress();
      }
    };
    window.addEventListener("blur", resetWhenUnavailable);
    window.addEventListener("pagehide", resetWhenUnavailable);
    document.addEventListener("visibilitychange", resetWhenHidden);

    return () => {
      window.removeEventListener("blur", resetWhenUnavailable);
      window.removeEventListener("pagehide", resetWhenUnavailable);
      document.removeEventListener("visibilitychange", resetWhenHidden);
    };
  }, [resetActionSequenceProgress]);

  useEffect(
    () => () => {
      if (sequenceNavigationTimerRef.current !== null) {
        window.clearTimeout(sequenceNavigationTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (activeBottomTab !== "home" || activeTopTab === "explore") {
      resetActionSequenceProgress();
    }
  }, [activeBottomTab, activeTopTab, resetActionSequenceProgress]);

  useEffect(() => {
    let active = true;
    void getPublishedKoraVideos()
      .then((publishedVideos) => {
        if (!active) return;
        const mappedVideos = publishedVideos.map((video) => {
          const theme = CATEGORY_GRADIENTS[video.category];
          return {
            id: video.id,
            category: video.category,
            title: video.title,
            caption: video.caption,
            hashtags: [video.category],
            audioTitle: "Kora video",
            durationSec: 30,
            sceneLines: [video.title, video.caption || "A Kora community video"],
            gradientFrom: theme.from,
            gradientVia: theme.via,
            gradientTo: theme.to,
            accentColor: theme.accent,
            videoUrl: getPublicKoraVideoUrl(video.videoUrl),
            likesCount: 0,
            sharesCount: 0,
            bookmarksCount: 0,
            viewsCount: 0,
          } satisfies FeedVideo;
        });
        setVideos(mappedVideos);
        setFeedError("");
      })
      .catch((error: unknown) => {
        if (active) {
          setFeedError(error instanceof Error ? error.message : "Could not load videos.");
        }
      })
      .finally(() => {
        if (active) setFeedLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const feedVideos = videos;

  const shareVideo = useMemo(
    () => videos.find((v) => v.id === shareVideoId) ?? null,
    [videos, shareVideoId],
  );

  useEffect(() => {
    setActiveVideoIndex(0);
    activeVideoIndexRef.current = 0;
    resetActionSequenceProgress();
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [activeTopTab, resetActionSequenceProgress]);

  // Observe active video slide during vertical scroll
  useEffect(() => {
    if (activeBottomTab !== "home" || activeTopTab === "explore") {
      return;
    }

    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const indexAttr = entry.target.getAttribute("data-slide-index");
            if (indexAttr !== null) {
              const nextIndex = Number(indexAttr);
              if (nextIndex > activeVideoIndexRef.current) {
                recordSequenceAction("next-video");
              } else if (nextIndex < activeVideoIndexRef.current) {
                resetActionSequenceProgress();
              }
              activeVideoIndexRef.current = nextIndex;
              setActiveVideoIndex(nextIndex);
            }
          }
        }
      },
      { root: container, threshold: 0.65 },
    );

    slideRefs.current.forEach((node) => {
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [
    feedVideos.length,
    activeBottomTab,
    activeTopTab,
    recordSequenceAction,
    resetActionSequenceProgress,
  ]);

  // Scroll to a selected clip when coming from Explore or Activity
  useEffect(() => {
    if (!pendingScrollVideoId || activeBottomTab !== "home" || activeTopTab === "explore") {
      return;
    }

    const targetIndex = feedVideos.findIndex((v) => v.id === pendingScrollVideoId);
    if (targetIndex >= 0) {
      const targetNode = slideRefs.current[targetIndex];
      targetNode?.scrollIntoView({ behavior: "auto" });
      activeVideoIndexRef.current = targetIndex;
      setActiveVideoIndex(targetIndex);
      resetActionSequenceProgress();
    }
    setPendingScrollVideoId(null);
  }, [
    pendingScrollVideoId,
    feedVideos,
    activeBottomTab,
    activeTopTab,
    resetActionSequenceProgress,
  ]);

  const scrollToSlide = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(feedVideos.length - 1, index));
      const targetNode = slideRefs.current[clamped];
      if (targetNode) {
        if (clamped > activeVideoIndexRef.current) {
          recordSequenceAction("next-video");
        } else if (clamped < activeVideoIndexRef.current) {
          resetActionSequenceProgress();
        }
        activeVideoIndexRef.current = clamped;
        targetNode.scrollIntoView({ behavior: "smooth" });
        setActiveVideoIndex(clamped);
      }
    },
    [feedVideos.length, recordSequenceAction, resetActionSequenceProgress],
  );

  // Keyboard navigation for desktop users
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (activeBottomTab !== "home" || activeTopTab === "explore") {
        return;
      }
      if (shareVideoId) return;

      const targetTag = (event.target as HTMLElement | null)?.tagName;
      if (targetTag === "INPUT" || targetTag === "TEXTAREA") return;

      if (event.key === "ArrowDown") {
        event.preventDefault();
        scrollToSlide(activeVideoIndex + 1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        scrollToSlide(activeVideoIndex - 1);
      } else if (event.key.toLowerCase() === "m") {
        setIsMuted((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeBottomTab,
    activeTopTab,
    shareVideoId,
    activeVideoIndex,
    scrollToSlide,
  ]);

  const toggleLike = (videoId: string) => {
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
    recordSequenceAction("like");
  };

  const toggleSave = (videoId: string) => {
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
    recordSequenceAction("save");
  };

  const handleOpenShare = (videoId: string) => {
    shareVideoIdRef.current = videoId;
    setShareVideoId(videoId);
    recordSequenceAction("share");
  };

  const handleCloseShare = () => {
    shareVideoIdRef.current = null;
    setShareVideoId(null);
    if (pendingSequenceNavigationRef.current) {
      pendingSequenceNavigationRef.current = false;
      openContinuePage();
    }
  };

  const handleShareCompleted = (videoId: string) => {
    setVideos((prev) =>
      prev.map((video) =>
        video.id === videoId
          ? { ...video, sharesCount: video.sharesCount + 1 }
          : video,
      ),
    );
  };

  const handleOpenSafeLink = useCallback(() => {
    navigate("/safelink");
  }, [navigate]);

  const handleOpenVideoFromGrid = (videoId: string) => {
    setActiveBottomTab("home");
    setActiveTopTab("for-you");
    setPendingScrollVideoId(videoId);
  };

  const showFeedOverlayHeader =
    activeBottomTab === "home" || activeBottomTab === "explore";

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0B0B0F] text-white selection:bg-[#FE2C55]/30 lg:flex-row">
      {/* Desktop sidebar + mobile bottom bar */}
      <FeedNav
        activeBottomTab={activeBottomTab}
        activeTopTab={activeTopTab}
        onSelectBottomTab={setActiveBottomTab}
        onSelectTopTab={setActiveTopTab}
      />

      {/* Main viewport */}
      <main className="relative flex-1 overflow-hidden">
        {/* Top category header (For You | Explore) */}
        {showFeedOverlayHeader && (
          <header
            className={`pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-center px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] lg:pt-4 ${
              activeBottomTab === "explore" || activeTopTab === "explore"
                ? "lg:hidden"
                : ""
            }`}
          >
            <div className="pointer-events-auto flex items-center gap-5 rounded-full border border-white/10 bg-black/45 px-5 py-2.5 shadow-lg shadow-black/10 backdrop-blur-xl">
              <button
                type="button"
                onClick={() => {
                  setActiveBottomTab("home");
                  setActiveTopTab("for-you");
                }}
                className={`relative pb-0.5 text-sm font-bold transition ${
                  activeTopTab === "for-you" && activeBottomTab === "home"
                    ? "text-white"
                    : "text-white/60 hover:text-white/90"
                }`}
              >
                For You
                {activeTopTab === "for-you" && activeBottomTab === "home" && (
                  <span className="absolute inset-x-2 -bottom-1 h-0.5 rounded-full bg-white" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveBottomTab("explore");
                  setActiveTopTab("explore");
                }}
                className={`relative pb-0.5 text-sm font-bold transition ${
                  activeBottomTab === "explore" || activeTopTab === "explore"
                    ? "text-white"
                    : "text-white/60 hover:text-white/90"
                }`}
              >
                Explore
                {(activeBottomTab === "explore" || activeTopTab === "explore") && (
                  <span className="absolute inset-x-2 -bottom-1 h-0.5 rounded-full bg-white" />
                )}
              </button>
            </div>

            <div className="pointer-events-auto absolute right-4 top-[calc(env(safe-area-inset-top)+0.75rem)] flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate("/feed-preferences")}
                aria-label="Settings"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white shadow-lg backdrop-blur-xl transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FE2C55]"
              >
                <SlidersHorizontal size={18} aria-hidden="true" />
              </button>
              {activeBottomTab === "home" && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveBottomTab("explore");
                    setActiveTopTab("explore");
                  }}
                  aria-label="Search and explore"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white shadow-lg backdrop-blur-xl transition hover:bg-black/65 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FE2C55] lg:hidden"
                >
                  <Search size={18} />
                </button>
              )}
            </div>
          </header>
        )}

        {activeBottomTab === "explore" || activeTopTab === "explore" ? (
          <ExploreView
            videos={videos}
            likedIds={likedIds}
            onSelectVideo={handleOpenVideoFromGrid}
          />
        ) : activeBottomTab === "inbox" ? (
          <InboxView
            items={INITIAL_ACTIVITY}
            onOpenVideo={handleOpenVideoFromGrid}
          />
        ) : feedLoading ? (
          <div className="flex h-full items-center justify-center text-sm text-zinc-400">
            Loading Kora videos…
          </div>
        ) : feedError ? (
          <div role="alert" className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="text-sm text-zinc-300">{feedError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-full bg-[#FE2C55] px-5 py-2 text-sm font-semibold text-white"
            >
              Try again
            </button>
          </div>
        ) : videos.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10 text-zinc-300">
              <Film size={28} />
            </div>
            <h2 className="mt-4 text-lg font-bold text-white">No published videos yet</h2>
            <p className="mt-1.5 max-w-xs text-sm text-zinc-400">
              Come back soon for videos from the Kora community.
            </p>
          </div>
        ) : (
          /* Vertical snap-scrolling short-video feed */
          <div className="relative h-full w-full">
            <div
              ref={scrollContainerRef}
              className="no-scrollbar h-full w-full snap-y snap-mandatory overflow-y-auto scroll-smooth"
            >
              {feedVideos.map((video, index) => {
                return (
                  <div
                    key={video.id}
                    ref={(el) => {
                      slideRefs.current[index] = el;
                    }}
                    data-slide-index={index}
                    className="flex h-full w-full shrink-0 snap-start snap-always items-center justify-center md:px-6 md:py-5"
                  >
                    <div className="relative flex h-full w-full items-center justify-center gap-4 md:max-w-[520px]">
                      {/* Video canvas (full screen on mobile, 9:16 card on tablet/desktop) */}
                      <div className="relative h-full w-full overflow-hidden bg-black md:aspect-[9/16] md:h-full md:max-h-[820px] md:w-auto md:rounded-2xl md:border md:border-white/10 md:shadow-2xl">
                        <VideoStage
                          video={video}
                          isActive={index === activeVideoIndex}
                          isMuted={isMuted}
                          isLiked={likedIds.has(video.id)}
                          onToggleMute={() => setIsMuted((prev) => !prev)}
                          onDoubleTapLike={() => toggleLike(video.id)}
                        />

                        {/* Mobile overlaid action rail */}
                        <div className="absolute bottom-5 right-3 z-40 md:hidden">
                          <VideoActionRail
                            video={video}
                            isLiked={likedIds.has(video.id)}
                            isSaved={savedIds.has(video.id)}
                            isActive={index === activeVideoIndex}
                            onToggleLike={() => toggleLike(video.id)}
                            onToggleSave={() => toggleSave(video.id)}
                            onOpenShare={() => handleOpenShare(video.id)}
                            onOpenSafeLink={handleOpenSafeLink}
                          />
                        </div>
                      </div>

                      {/* Tablet & desktop side action rail */}
                      <div className="hidden self-end pb-4 md:block">
                        <VideoActionRail
                          video={video}
                          isLiked={likedIds.has(video.id)}
                          isSaved={savedIds.has(video.id)}
                          isActive={index === activeVideoIndex}
                          onToggleLike={() => toggleLike(video.id)}
                          onToggleSave={() => toggleSave(video.id)}
                          onOpenShare={() => handleOpenShare(video.id)}
                          onOpenSafeLink={handleOpenSafeLink}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop vertical step controls */}
            <div className="pointer-events-none absolute right-6 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-3 lg:flex">
              <button
                type="button"
                onClick={() => scrollToSlide(activeVideoIndex - 1)}
                disabled={activeVideoIndex === 0}
                aria-label="Previous video"
                className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#181820]/90 text-white shadow-lg transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronUp size={22} />
              </button>
              <button
                type="button"
                onClick={() => scrollToSlide(activeVideoIndex + 1)}
                disabled={activeVideoIndex >= feedVideos.length - 1}
                aria-label="Next video"
                className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#181820]/90 text-white shadow-lg transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronDown size={22} />
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Modals & sheets */}
      <ShareSheet
        video={shareVideo}
        isSaved={shareVideo ? savedIds.has(shareVideo.id) : false}
        onClose={handleCloseShare}
        onToggleSave={toggleSave}
        onShareCompleted={handleShareCompleted}
      />

    </div>
  );
}
