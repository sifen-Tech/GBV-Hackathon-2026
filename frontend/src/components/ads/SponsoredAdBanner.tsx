import { useEffect, useRef, useState } from "react";
import { ExternalLink, Megaphone } from "lucide-react";
import {
  fetchPublicAds,
  resolveAdMediaSrc,
  trackAdClick,
  trackAdImpression,
  type AdPlacement,
  type PublicAdItem,
} from "../../api/adApi";

interface SponsoredAdBannerProps {
  placement: AdPlacement;
  variant?: "light" | "dark";
  className?: string;
}

/**
 * Displays clearly labeled sponsored advertisements ONLY in approved public
 * placements. Never performs survivor targeting or renders on sensitive pages.
 */
export default function SponsoredAdBanner({
  placement,
  variant = "light",
  className = "",
}: SponsoredAdBannerProps) {
  const [ad, setAd] = useState<PublicAdItem | null>(null);
  const impressionTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchPublicAds(placement)
      .then((ads) => {
        if (cancelled) return;
        const chosen = ads[0] ?? null;
        setAd(chosen);
        if (chosen && impressionTrackedRef.current !== chosen.ad_id) {
          impressionTrackedRef.current = chosen.ad_id;
          void trackAdImpression(chosen.ad_id);
        }
      })
      .catch(() => {
        if (!cancelled) setAd(null);
      });
    return () => {
      cancelled = true;
    };
  }, [placement]);

  if (!ad) return null;

  const mediaSrc = resolveAdMediaSrc(ad.media_url);
  const isDark = variant === "dark";

  const handleClick = () => {
    void trackAdClick(ad.ad_id);
  };

  return (
    <aside
      aria-label="Sponsored Advertisement"
      className={`overflow-hidden rounded-2xl border p-4 shadow-sm ${
        isDark
          ? "border-white/15 bg-[#16161D] text-white"
          : "border-[#DCE8D9] bg-white text-[#173B28]"
      } ${className}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
            isDark
              ? "bg-white/10 text-zinc-200"
              : "bg-[#E7F1E3] text-[#176B3A]"
          }`}
        >
          <Megaphone size={11} />
          Sponsored
        </span>
        <span
          className={`text-[11px] ${isDark ? "text-zinc-400" : "text-[#5B6F62]"}`}
        >
          {ad.advertiser_company || ad.advertiser_name}
        </span>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {mediaSrc && (
          <div className="h-28 w-full shrink-0 overflow-hidden rounded-xl bg-black/10 sm:w-44">
            {ad.media_type === "video" ? (
              <video
                src={mediaSrc}
                controls
                muted
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <img
                src={mediaSrc}
                alt={ad.title}
                className="h-full w-full object-cover"
              />
            )}
          </div>
        )}

        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold leading-snug">{ad.title}</h3>
          <p
            className={`mt-1 line-clamp-2 text-xs leading-5 ${
              isDark ? "text-zinc-300" : "text-[#5B6F62]"
            }`}
          >
            {ad.description}
          </p>
          <a
            href={ad.destination_url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleClick}
            className={`mt-3 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              isDark
                ? "bg-white text-black hover:bg-zinc-200"
                : "bg-[#2F8F4E] text-white hover:bg-[#176B3A]"
            }`}
          >
            <span>Learn More</span>
            <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </aside>
  );
}
