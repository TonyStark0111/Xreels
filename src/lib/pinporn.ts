import type { FeedPage, Reel } from "./types";

// ---------------------------------------------------------------------------
// PinPorn (pin.porn) — LIVE aggregator, fetched in the visitor's
// browser through a small Cloudflare Worker relay.
//
// Why the relay: pin.porn's API (pin.porn/api/videoInfo/) returns
// 403 to datacenter egress (verified from Netlify functions) and
// sends no CORS headers, so neither this site's server nor the
// browser can call it directly. Cloudflare Workers egress passes
// pin.porn's bot check (verified live), so the browser calls the
// relay Worker, which fetches the API server-side and returns the
// JSON with CORS headers. Only the small JSON goes through the
// Worker — videos and posters load straight from pin.porn.
//
// The relay only allows https://pin.porn/api/ targets (allowlist
// in the Worker code, see README). Its address is the single
// constant below.
// ---------------------------------------------------------------------------

export const PINPORN_RELAY = "https://pinporn-relay.workers.dev";

const PER_PAGE = 20;

function itemToReel(item: any): Reel | null {
  const link = typeof item?.link === "string" ? item.link : "";
  if (!link.includes("/get_file/")) return null;
  const user = item?.user || {};
  const userName =
    String(user?.userTitle || item?.cs?.csName || "pinporn").trim() ||
    "pinporn";
  const userId = user?.userId ? String(user.userId) : null;
  const profileUrl = userId ? `https://pin.porn/user/${userId}` : null;
  const tags: any[] = Array.isArray(item?.tags) ? item.tags : [];
  return {
    id: `pp${item.id}`,
    userName,
    avatar: null,
    videoUrl: link,
    sdUrl: null,
    poster: typeof item?.screen === "string" ? item.screen : null,
    width: 720,
    height: 1280,
    duration: null,
    tags: tags
      .map((t) => String(t?.tag || ""))
      .filter(Boolean)
      .slice(0, 6),
    views: null,
    createdAt: null,
    profileUrl,
    sourceUrl: profileUrl,
  };
}

/**
 * One feed page from the live pin.porn API, via the relay. The
 * API randomises its selection; a random from_video cursor both
 * varies the batch and keeps every relay URL unique.
 */
export async function fetchPinpornPage(page: number): Promise<FeedPage> {
  const p = Math.max(1, page || 1);
  const cursor = 1 + Math.floor(Math.random() * 200000);
  const apiUrl = `https://pin.porn/api/videoInfo/?ipp=${PER_PAGE}&from_video=${cursor}`;
  const res = await fetch(
    `${PINPORN_RELAY}/?u=${encodeURIComponent(apiUrl)}`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error(`pinporn relay HTTP ${res.status}`);
  const data: any = await res.json();
  const raw: any[] = Array.isArray(data?.data) ? data.data : [];
  const items: Reel[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const reel = itemToReel(item);
    if (reel && !seen.has(reel.id)) {
      seen.add(reel.id);
      items.push(reel);
    }
  }
  // Shuffle so the batch order differs on every load.
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return { items, page: p, pages: null, total: null, nextPage: p + 1 };
}
