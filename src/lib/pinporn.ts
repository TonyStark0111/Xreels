import type { FeedPage, Reel } from "./types";

// ---------------------------------------------------------------------------
// PinPorn (pin.porn) — open JSON API, no key, no login.
//
// - Feed: GET https://pin.porn/api/videoInfo/?ipp=N returns clean
//   JSON (id, title, creator, tags, poster, direct file link).
//   The endpoint randomises its selection on every call, so each
//   fetch is a fresh batch from a ~230k-video catalogue; the page
//   parameter is accepted but the pool is effectively endless.
// - Files: pin.porn/get_file/<hash>/…mp4 links 302 to the storage
//   host and play openly — verified 206 video/mp4 with no referer
//   and with a foreign referer. Single rendition per video
//   (portrait, ~614×1080), so sdUrl stays null and the player's
//   quality fallback serves the same file.
// - Posters: KVS screenshots, 180×320 portrait only (larger
//   variants 404). No duration is published by the API.
// ---------------------------------------------------------------------------

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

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

export async function getPinpornFeed(page: number): Promise<FeedPage> {
  const p = Math.max(1, page || 1);
  // A random from_video cursor both varies the batch and makes
  // the URL unique per request, so no cache layer can pin one
  // batch for every visitor.
  const cursor = 1 + Math.floor(Math.random() * 200000);
  const res = await fetch(
    `https://pin.porn/api/videoInfo/?ipp=${PER_PAGE}&from_video=${cursor}`,
    {
      headers: {
        "User-Agent": UA,
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://pin.porn/",
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-origin",
      },
      cache: "no-store",
    },
  );
  if (!res.ok) throw new Error(`pinporn HTTP ${res.status}`);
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
  return { items, page: p, pages: null, total: null, nextPage: p + 1 };
}
