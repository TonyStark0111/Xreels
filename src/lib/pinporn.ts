import type { FeedPage, Reel } from "./types";
import catalog from "../data/pinporn.json";

// ---------------------------------------------------------------------------
// PinPorn (pin.porn) — snapshot catalogue, harvested from its API.
//
// Why a snapshot: pin.porn's API (pin.porn/api/videoInfo/) is open
// from residential connections but returns 403 to datacenter
// egress (verified from Netlify functions, and the big public
// proxies are blocked the same way), so a live server-side feed
// cannot work from this host. The catalogue was therefore crawled
// once via the per-video API (/api/video/?video_id=N) into
// src/data/pinporn.json — the same repo-files approach the
// desi-xxx-shorts project uses. ~12k portrait shorts with real
// titles, creators and tags.
//
// Files: pin.porn/get_file/<hash>/…mp4 links 302 to the storage
// host and play in visitors' browsers openly — verified 206
// video/mp4 with no referer. Single rendition per video
// (~614×1080), so sdUrl stays null and the player's quality
// fallback serves the same file. Posters are the deterministic
// KVS screenshot URL (180×320). No duration is published.
// Refreshing the catalogue = re-run the crawl and replace the
// JSON file; nothing else changes.
// ---------------------------------------------------------------------------

interface CatalogItem {
  id: string;
  userName: string;
  userId: string;
  videoUrl: string;
  poster: string | null;
  tags: string[];
}

const ITEMS = catalog as unknown as CatalogItem[];
const PER_PAGE = 20;

function itemToReel(item: CatalogItem): Reel {
  const profileUrl = item.userId
    ? `https://pin.porn/user/${item.userId}`
    : null;
  return {
    id: item.id,
    userName: item.userName || "pinporn",
    avatar: null,
    videoUrl: item.videoUrl,
    sdUrl: null,
    poster: item.poster,
    width: 720,
    height: 1280,
    duration: null,
    tags: (item.tags || []).slice(0, 6),
    views: null,
    createdAt: null,
    profileUrl,
    sourceUrl: profileUrl,
  };
}

export async function getPinpornFeed(page: number): Promise<FeedPage> {
  const p = Math.max(1, page || 1);
  if (ITEMS.length === 0) throw new Error("pinporn catalogue is empty");
  // Random sample without replacement on every call; the client's
  // freshMode seen-skip handles repeats across the session.
  const picked = new Set<number>();
  const target = Math.min(PER_PAGE, ITEMS.length);
  while (picked.size < target) {
    picked.add(Math.floor(Math.random() * ITEMS.length));
  }
  const items = Array.from(picked).map((i) => itemToReel(ITEMS[i]));
  return { items, page: p, pages: null, total: ITEMS.length, nextPage: p + 1 };
}
