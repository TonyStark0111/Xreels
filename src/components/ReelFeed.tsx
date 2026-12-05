"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FeedPage, Reel } from "@/lib/types";
import VastAdSlide from "@/components/VastAdSlide";
import {
  adsAreConfigured,
  DEFAULT_ADS_CONFIG,
  resolveAdsConfig,
  type AdsConfig,
} from "@/lib/ads/config";
import {
  QUALITY_EVENT,
  readQuality,
  resolveQuality,
  type Quality,
  type ResolvedQuality,
} from "@/lib/quality";

// ---------------------------------------------------------------------------
// Vertical snap-scroll reel feed (TikTok/Reels style).
// - One reel fills the screen at a time (CSS scroll-snap; slide height
//   is the stable --app-h variable, NOT 100dvh — dvh changes when the
//   mobile browser's URL bar hides/shows mid-scroll, which resizes
//   every slide, shifts all snap points, and makes the feed land on
//   the wrong reel when the swipe direction flips. --app-h IS
//   re-measured when the bar shows/hides, but only once the feed is
//   at rest, and the feed is re-snapped to the active slide —
//   freezing it entirely left slides shorter than the screen, so
//   the next reel peeked in at the bottom.)
// - Only the active reel plays; all others are paused (IntersectionObserver
//   at 0.6 visibility). Videos further than one slide away get no src
//   preload beyond their poster, to keep swiping light.
// - Infinite scroll: a sentinel near the end loads the next page.
// ---------------------------------------------------------------------------

interface Props {
  /** API base URL; `page` is appended, e.g. "/api/feed?order=trending" */
  apiBase?: string;
  /**
   * Custom page loader (client-side sources). When given, it
   * replaces the apiBase fetch entirely.
   */
  fetchPage?: (page: number) => Promise<FeedPage>;
  emptyText?: string;
  /**
   * Home feed freshness: start at a random page, walk a rotated page
   * queue, and skip reels this device has already been shown (kept in
   * localStorage) so repeat visits don't replay the same videos in
   * the same order.
   */
  freshMode?: boolean;
}

const SEEN_KEY = "xreels_seen_v1";
const SEEN_CAP = 400;

function shareUrl(reel: Reel): string {
  return reel.sourceUrl || `https://www.redgifs.com/watch/${reel.id}`;
}

export default function ReelFeed({ apiBase, fetchPage, emptyText, freshMode }: Props) {
  const [items, setItems] = useState<Reel[]>([]);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedId, setPausedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [quality, setQualityState] = useState<Quality>("auto");
  const [resolved, setResolved] = useState<ResolvedQuality>("hd");
  const [adsConfig, setAdsConfig] = useState<AdsConfig>(DEFAULT_ADS_CONFIG);
  const [adLocked, setAdLocked] = useState(false);
  // Scroll position the ad swipe-lock holds (shared with the height
  // effect below, so a height change can keep the lock aligned).
  const lockTopRef = useRef(0);
  const resumeAtRef = useRef<number | null>(null);

  // Advertising settings (site defaults + this browser's /admin
  // overrides) are read once on mount.
  useEffect(() => {
    setAdsConfig(resolveAdsConfig());
  }, []);

  // Pin the feed height (--app-h) to a measured px value: the
  // *visible* viewport height (visualViewport), not innerHeight —
  // innerHeight includes the strip hidden behind the browser's
  // bottom bar, which made slides taller than the screen and let
  // the next reel peek in at the bottom edge.
  //
  // The height is NOT frozen: when Chrome's URL bar hides, the
  // viewport grows (~56px) and a frozen height leaves slides
  // shorter than the screen, so the next reel peeks in at the
  // bottom (the bug in the 2026-12-05 screenshot). So a height
  // change IS applied — but only when the feed is at rest, and the
  // feed is re-snapped to the active slide at the new height, so
  // the snap points never move under a swipe (that was the
  // direction-flip jump bug). A change that arrives mid-swipe is
  // held as pending and applied 200ms after scrolling stops.
  // visualViewport 'resize' is the event that fires when the URL
  // bar shows/hides; window 'resize' alone does not always fire.
  useEffect(() => {
    const rootEl = document.documentElement;
    const feedEl = () => feedRef.current;
    const visibleH = () =>
      Math.round(window.visualViewport?.height ?? window.innerHeight);
    let lastW = window.innerWidth;
    let lastH = visibleH();
    let scrolling = false;
    let pendingH: number | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const apply = (h: number) => {
      lastW = window.innerWidth;
      lastH = h;
      rootEl.style.setProperty("--app-h", `${h}px`);
      // Re-align the feed to the active slide at the new height.
      // lockTopRef keeps the ad swipe-lock consistent if a lock
      // is holding the scroll position.
      const feed = feedEl();
      if (feed) {
        const top = activeRef.current * h;
        feed.scrollTop = top;
        lockTopRef.current = top;
      }
    };
    const noteScroll = () => {
      scrolling = true;
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        scrolling = false;
        if (pendingH !== null) {
          const h = pendingH;
          pendingH = null;
          apply(h);
        }
      }, 200);
    };
    const onViewport = () => {
      const h = visibleH();
      if (Math.abs(h - lastH) <= 2) return;
      // A width change (rotation) always applies immediately; a
      // height-only change waits for the feed to settle.
      if (window.innerWidth !== lastW || !scrolling) {
        apply(h);
      } else {
        pendingH = h;
      }
    };
    const onOrientation = () => apply(visibleH());
    apply(lastH);
    const feed = feedEl();
    feed?.addEventListener("scroll", noteScroll, { passive: true });
    feed?.addEventListener("touchstart", noteScroll, { passive: true });
    window.addEventListener("resize", onViewport);
    window.addEventListener("orientationchange", onOrientation);
    window.visualViewport?.addEventListener("resize", onViewport);
    return () => {
      feed?.removeEventListener("scroll", noteScroll);
      feed?.removeEventListener("touchstart", noteScroll);
      window.removeEventListener("resize", onViewport);
      window.removeEventListener("orientationchange", onOrientation);
      window.visualViewport?.removeEventListener("resize", onViewport);
      if (settleTimer) clearTimeout(settleTimer);
      rootEl.style.removeProperty("--app-h");
    };
  }, []);

  // Quality choice comes from the top-bar pills (localStorage + event).
  useEffect(() => {
    const apply = (q: Quality) => {
      // Remember where the current reel was, so the switch doesn't
      // restart it from zero.
      const activeSlide = slidesRef.current[activeRef.current];
      const activeReel =
        activeSlide?.kind === "reel" ? activeSlide.reel : undefined;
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
  const pageQueueRef = useRef<number[] | null>(null);
  // freshMode infinite scroll: the queue is refilled with the next
  // block of pages whenever it runs out, and wraps back to page 1
  // once the catalogue's real page count is passed — the feed
  // never reaches an end point.
  const queueTopRef = useRef(21);
  const knownPagesRef = useRef<number | null>(null);
  const seenRef = useRef<Set<string> | null>(null);
  const loadingRef = useRef(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef(new Map<string, HTMLVideoElement>());
  const itemsRef = useRef<Reel[]>([]);
  itemsRef.current = items;
  const activeRef = useRef(0);
  activeRef.current = active;

  // The rendered list interleaves sponsored VAST ad slides between
  // organic reels (see src/lib/ads). Ad slides are only inserted when
  // a network is configured with a VAST URL, and they never count as
  // organic content. `active` indexes slides, not reels.
  type Slide = { kind: "reel"; reel: Reel } | { kind: "ad"; id: string };
  const slides = useMemo<Slide[]>(() => {
    if (!adsAreConfigured(adsConfig)) {
      return items.map((reel) => ({ kind: "reel" as const, reel }));
    }
    const out: Slide[] = [];
    items.forEach((reel, idx) => {
      out.push({ kind: "reel", reel });
      if ((idx + 1) % adsConfig.frequency === 0) {
        out.push({ kind: "ad", id: `vad-${idx + 1}` });
      }
    });
    return out;
  }, [items, adsConfig]);
  const slidesRef = useRef<Slide[]>([]);
  slidesRef.current = slides;
  const slideIndexById = useMemo(() => {
    const map = new Map<string, number>();
    slides.forEach((s, i) => {
      if (s.kind === "reel") map.set(s.reel.id, i);
    });
    return map;
  }, [slides]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }, []);

  // freshMode setup, done lazily on the first load: a rotated page
  // queue starting at a random page, plus this device's seen set.
  const initFresh = useCallback(() => {
    if (!freshMode || pageQueueRef.current !== null) return;
    const start = 1 + Math.floor(Math.random() * 8); // pages 1..8
    const queue: number[] = [];
    for (let p = start; p < start + 12; p++) queue.push(p);
    for (let p = 1; p < start; p++) queue.push(p);
    pageQueueRef.current = queue;
    queueTopRef.current = start + 12; // first page not yet queued
    const seen = new Set<string>();
    try {
      const raw = window.localStorage.getItem(SEEN_KEY);
      if (raw) for (const id of JSON.parse(raw)) seen.add(String(id));
    } catch {}
    seenRef.current = seen;
  }, [freshMode]);

  const persistSeen = useCallback(() => {
    if (!seenRef.current) return;
    try {
      const arr = Array.from(seenRef.current).slice(-SEEN_CAP);
      window.localStorage.setItem(SEEN_KEY, JSON.stringify(arr));
    } catch {}
  }, []);

  // Top the page queue up with the next block of 20 pages
  // (rotated, so a new cycle doesn't replay in the same order).
  // Once the block would pass the catalogue's real page count,
  // wrap back to page 1 — combined with the seen-set reset in
  // loadMore, the feed cycles forever instead of ending.
  const refillQueue = useCallback(() => {
    const queue = pageQueueRef.current;
    if (!queue) return;
    const known = knownPagesRef.current;
    let start = queueTopRef.current;
    if (known !== null && start > known) start = 1;
    const block: number[] = [];
    for (let p = start; p < start + 20; p++) {
      if (known !== null && p > known) break;
      block.push(p);
    }
    if (block.length === 0) {
      const top = Math.min(20, known ?? 20);
      for (let p = 1; p <= top; p++) block.push(p);
      start = 1;
    }
    const rot =
      block.length > 1 ? Math.floor(Math.random() * block.length) : 0;
    queue.push(...block.slice(rot), ...block.slice(0, rot));
    queueTopRef.current = start + block.length;
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingRef.current) return;
    initFresh();
    const queue = freshMode ? pageQueueRef.current : null;
    if (freshMode) {
      if (!queue) return;
      if (queue.length === 0) refillQueue();
    } else if (nextPageRef.current === null) {
      return;
    }
    loadingRef.current = true;
    let firstPageTried: number | null = null;
    try {
      // In freshMode, keep fetching until at least one unseen reel
      // is appended — a whole page can already have been shown on a
      // previous visit. The queue refills forever (wrapping at the
      // catalogue's end); if a full pass still finds nothing unseen,
      // the seen memory is reset and one more pass runs, so the
      // feed cycles instead of reaching an end point.
      let appended = false;
      for (let pass = 0; pass < 2 && !appended; pass++) {
        if (pass === 1) {
          seenRef.current?.clear();
          persistSeen();
        }
        for (let attempt = 0; attempt < 6; attempt++) {
          let page: number;
          if (freshMode) {
            if (!queue) break;
            if (queue.length === 0) refillQueue();
            if (queue.length === 0) break;
            page = queue.shift()!;
          } else {
            if (nextPageRef.current === null) break;
            page = nextPageRef.current;
          }
          if (firstPageTried === null) firstPageTried = page;
          let data: FeedPage;
          if (fetchPage) {
            data = await fetchPage(page);
          } else {
            const base = apiBase || "";
            const sep = base.includes("?") ? "&" : "?";
            const res = await fetch(`${base}${sep}page=${page}`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            data = (await res.json()) as FeedPage;
          }
          if (!freshMode) {
            nextPageRef.current = data.nextPage;
            setItems((prev) => {
              const have = new Set(prev.map((r) => r.id));
              return [...prev, ...data.items.filter((r) => !have.has(r.id))];
            });
            appended = true;
            break;
          }
          // Remember the real page count and drop queued pages
          // beyond it (refills wrap to page 1 instead).
          if (data.pages && queue) {
            knownPagesRef.current = data.pages;
            for (let i = queue.length - 1; i >= 0; i--) {
              if (queue[i] > data.pages) queue.splice(i, 1);
            }
          }
          const have = new Set(itemsRef.current.map((r) => r.id));
          const fresh = data.items.filter(
            (r) => !have.has(r.id) && !seenRef.current?.has(r.id),
          );
          if (fresh.length === 0) continue;
          for (const r of fresh) seenRef.current?.add(r.id);
          persistSeen();
          setItems((prev) => {
            const haveNow = new Set(prev.map((r) => r.id));
            return [...prev, ...fresh.filter((r) => !haveNow.has(r.id))];
          });
          appended = true;
          break;
        }
      }
      setError(null);
    } catch {
      if (firstPageTried !== null && itemsRef.current.length === 0) {
        setError("Couldn't load the feed. Try again.");
      }
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [apiBase, fetchPage, freshMode, initFresh, persistSeen, refillQueue]);

  useEffect(() => {
    loadMore();
  }, [loadMore]);

  // Load the next page when the user gets within 4 slides of the end.
  useEffect(() => {
    if (items.length > 0 && active >= slides.length - 4) loadMore();
  }, [active, items.length, slides.length, loadMore]);

  // Active-slide detection.
  useEffect(() => {
    const root = feedRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // During a fast swipe several slides can report in one
        // batch; the most visible one is the real active slide.
        // Taking entries in delivery order can leave `active` on a
        // stale slide after a direction flip.
        let best: IntersectionObserverEntry | null = null;
        for (const e of entries) {
          if (
            e.isIntersecting &&
            (!best || e.intersectionRatio > best.intersectionRatio)
          ) {
            best = e;
          }
        }
        if (best) {
          const idx = Number(
            (best.target as HTMLElement).dataset.index || 0,
          );
          setActive(idx);
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll(".slide").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [slides.length]);

  // Play only the active video; pause everything else.
  useEffect(() => {
    videoRefs.current.forEach((video, id) => {
      const idx = slideIndexById.get(id) ?? -1;
      if (idx === active && pausedId !== id) {
        video.muted = muted;
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    });
  }, [active, slideIndexById, muted, pausedId]);

  // Ad swipe lock: while an ad slide reports itself locked (the
  // first seconds of playback), block every scroll input on the feed
  // and snap back any drift, so the user cannot swipe away until the
  // ad slide releases the lock.
  useEffect(() => {
    if (!adLocked) return;
    const feed = feedRef.current;
    if (!feed) return;
    lockTopRef.current = feed.scrollTop;
    const block = (e: Event) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", " "].includes(e.key)) {
        e.preventDefault();
      }
    };
    const onScroll = () => {
      if (Math.abs(feed.scrollTop - lockTopRef.current) > 2) {
        feed.scrollTop = lockTopRef.current;
      }
    };
    feed.addEventListener("touchmove", block, { passive: false });
    feed.addEventListener("wheel", block, { passive: false });
    feed.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      feed.removeEventListener("touchmove", block);
      feed.removeEventListener("wheel", block);
      feed.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
    };
  }, [adLocked]);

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
            pageQueueRef.current = null;
            queueTopRef.current = 21;
            knownPagesRef.current = null;
            seenRef.current = null;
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
        {slides.map((slide, i) => {
          if (slide.kind === "ad") {
            return (
              <section className="slide vad-slide" key={slide.id} data-index={i}>
                <VastAdSlide
                  active={i === active}
                  config={adsConfig}
                  onLockChange={setAdLocked}
                />
              </section>
            );
          }
          const reel = slide.reel;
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
                {reel.profileUrl ? (
                  <a
                    href={reel.profileUrl}
                    target="_blank"
                    rel="noreferrer"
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
                  </a>
                ) : (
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
                )}
                {reel.tags.length > 0 && (
                  <div className="tag-row">
                    {reel.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="tag-chip">
                        #{tag}
                      </span>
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
