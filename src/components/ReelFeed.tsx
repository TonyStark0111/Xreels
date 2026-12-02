"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FeedPage, Reel } from "@/lib/types";
import {
  QUALITY_EVENT,
  readQuality,
  resolveQuality,
  type Quality,
  type ResolvedQuality,
} from "@/lib/quality";

// ---------------------------------------------------------------------------
// Vertical snap-scroll reel feed (TikTok/Reels style).
// - One reel fills the screen at a time (CSS scroll-snap, 100dvh slides).
// - Only the active reel plays; all others are paused (IntersectionObserver
//   at 0.6 visibility). Videos further than one slide away get no src
//   preload beyond their poster, to keep swiping light.
// - Infinite scroll: a sentinel near the end loads the next page.
// ---------------------------------------------------------------------------

interface Props {
  /** API base URL; `page` is appended, e.g. "/api/feed?order=trending" */
  apiBase: string;
  emptyText?: string;
}

function shareUrl(reel: Reel): string {
  return `https://www.redgifs.com/watch/${reel.id}`;
}

export default function ReelFeed({ apiBase, emptyText }: Props) {
  const [items, setItems] = useState<Reel[]>([]);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedId, setPausedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [quality, setQualityState] = useState<Quality>("auto");
  const [resolved, setResolved] = useState<ResolvedQuality>("hd");
  const resumeAtRef = useRef<number | null>(null);

  // Quality choice comes from the top-bar pills (localStorage + event).
  useEffect(() => {
    const apply = (q: Quality) => {
      // Remember where the current reel was, so the switch doesn't
      // restart it from zero.
      const activeReel = itemsRef.current[activeRef.current];
      const video = activeReel
        ? videoRefs.current.get(activeReel.id)
        : undefined;
      if (video && video.currentTime > 0) {
        resumeAtRef.current = video.currentTime;
      }
      setQualityState(q);
      setResolved(resolveQuality(q));
    };
    apply(readQuality());
    const onEvent = (e: Event) =>
      apply((e as CustomEvent<Quality>).detail || readQuality());
    window.addEventListener(QUALITY_EVENT, onEvent);
    return () => window.removeEventListener(QUALITY_EVENT, onEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickUrl = useCallback(
    (reel: Reel) =>
      resolved === "sd" ? reel.sdUrl || reel.videoUrl : reel.videoUrl,
    [resolved],
  );

  const nextPageRef = useRef<number | null>(1);
  const loadingRef = useRef(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef(new Map<string, HTMLVideoElement>());
  const itemsRef = useRef<Reel[]>([]);
  itemsRef.current = items;
  const activeRef = useRef(0);
  activeRef.current = active;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }, []);

  const loadMore = useCallback(async () => {
    const page = nextPageRef.current;
    if (page === null || loadingRef.current) return;
    loadingRef.current = true;
    try {
      const sep = apiBase.includes("?") ? "&" : "?";
      const res = await fetch(`${apiBase}${sep}page=${page}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as FeedPage;
      setItems((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...data.items.filter((r) => !seen.has(r.id))];
      });
      nextPageRef.current = data.nextPage;
      setError(null);
    } catch {
      if (page === 1) setError("Couldn't load the feed. Try again.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    loadMore();
  }, [loadMore]);

  // Load the next page when the user gets within 4 reels of the end.
  useEffect(() => {
    if (items.length > 0 && active >= items.length - 4) loadMore();
  }, [active, items.length, loadMore]);

  // Active-slide detection.
  useEffect(() => {
    const root = feedRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const idx = Number((e.target as HTMLElement).dataset.index || 0);
            setActive(idx);
          }
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll(".slide").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items.length]);

  // Play only the active video; pause everything else.
  useEffect(() => {
    videoRefs.current.forEach((video, id) => {
      const idx = items.findIndex((r) => r.id === id);
      if (idx === active && pausedId !== id) {
        video.muted = muted;
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  }, [active, items, muted, pausedId]);

  const togglePause = (reel: Reel) => {
    setPausedId((cur) => (cur === reel.id ? null : reel.id));
  };

  const onShare = async (reel: Reel) => {
    const url = shareUrl(reel);
    try {
      if (navigator.share) {
        await navigator.share({ url });
        return;
      }
      throw new Error("no-share");
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        showToast("Link copied");
      } catch {
        showToast("Couldn't share");
      }
    }
  };

  if (loading && items.length === 0) {
    return <div className="feed-status">Loading…</div>;
  }
  if (error && items.length === 0) {
    return (
      <div className="feed-status">
        <p>{error}</p>
        <button
          type="button"
          className="retry-btn"
          onClick={() => {
            nextPageRef.current = 1;
            setLoading(true);
            loadMore();
          }}
        >
          Retry
        </button>
      </div>
    );
  }
  if (!loading && items.length === 0) {
    return <div className="feed-status">{emptyText || "No reels found."}</div>;
  }

  return (
    <>
      <div className="feed" ref={feedRef}>
        {items.map((reel, i) => {
          const near = Math.abs(i - active) <= 1;
          return (
            <section className="slide" key={reel.id} data-index={i}>
              <video
                ref={(el) => {
                  if (el) videoRefs.current.set(reel.id, el);
                  else videoRefs.current.delete(reel.id);
                }}
                className="slide-video"
                // No referrerPolicy prop here: React 18 types lack it for
                // <video>. The document-wide <meta name="referrer"
                // content="no-referrer"> in layout.tsx covers video and
                // poster fetches (RedGIFs' CDN 403s our Referer).
                src={near ? pickUrl(reel) : undefined}
                poster={reel.poster || undefined}
                muted={muted}
                loop
                playsInline
                preload={i === active ? "auto" : near ? "metadata" : "none"}
                onClick={() => togglePause(reel)}
                onLoadedMetadata={(e) => {
                  if (resumeAtRef.current !== null && i === activeRef.current) {
                    e.currentTarget.currentTime = resumeAtRef.current;
                    resumeAtRef.current = null;
                  }
                }}
              />
              {pausedId === reel.id && (
                <div className="pause-icon" aria-hidden="true">
                  ❚❚
                </div>
              )}
              <div className="slide-actions">
                <button
                  type="button"
                  className="round-btn"
                  aria-label={muted ? "Unmute" : "Mute"}
                  onClick={() => setMuted((m) => !m)}
                >
                  {muted ? "🔇" : "🔊"}
                </button>
                <button
                  type="button"
                  className="round-btn"
                  aria-label="Share"
                  onClick={() => onShare(reel)}
                >
                  ↗
                </button>
              </div>
              <div className="slide-meta">
                <Link
                  href={`/creator/${encodeURIComponent(reel.userName)}`}
                  className="creator-chip"
                >
                  {reel.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="creator-avatar"
                      referrerPolicy="no-referrer"
                      src={reel.avatar}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span className="creator-avatar creator-avatar--letter">
                      {(reel.userName || "?").slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span>@{reel.userName}</span>
                </Link>
                {reel.tags.length > 0 && (
                  <div className="tag-row">
                    {reel.tags.slice(0, 3).map((tag) => (
                      <Link
                        key={tag}
                        className="tag-chip"
                        href={`/search?q=${encodeURIComponent(tag)}`}
                      >
                        #{tag}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
