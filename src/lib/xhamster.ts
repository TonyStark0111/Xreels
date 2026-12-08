import type { FeedPage, Reel } from "./types";

// ---------------------------------------------------------------------------
// xHamster Shorts ("Moments") — scraped from xhamster.com, no API key.
//
// - Listing: category shorts pages (e.g. /categories/amateur/shorts)
//   are server-rendered with ~46 /shorts/<slug> links each and
//   paginate with ?page=N. The main /shorts page only embeds its
//   first moment, so categories are the feed source; the feed
//   rotates through them page by page.
// - Detail: every shorts page embeds a window.initials JSON whose
//   layoutPage.momentProps is the full model — direct MP4
//   renditions on xhcdn.com (signed, valid ~24h), poster, duration,
//   author. Playback verified open: 206 with no referer.
// - Portrait only: orientation is read from the poster's
//   s(w:…,h:…) crop params, which follow the video's real aspect
//   (verified against the actual MP4: 240x426 portrait while the
//   HLS ladder string misleadingly lists landscape sizes).
// ---------------------------------------------------------------------------

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const CATEGORIES = [
  "amateur",
  "latina",
  "big-tits",
  "homemade",
  "lesbian",
  "ukrainian",
];

const PER_PAGE = 10;
const DETAIL_SCAN_LIMIT = 30;
const PAGE_CACHE_MS = 30 * 60 * 1000;
const DETAIL_CACHE_MS = 6 * 60 * 60 * 1000;

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html" },
    redirect: "follow",
    // Scraped pages must never come from Next's fetch cache — a
    // single bad upstream response would otherwise be served for
    // every visitor until it expires (this bit the GifReels feed).
    next: { revalidate: 0 },
  });
  if (!res.ok) throw new Error(`xhamster HTTP ${res.status}`);
  return res.text();
}

/** Extract and parse the page's window.initials={…} JSON blob. */
function parseInitials(html: string): any | null {
  const marker = "window.initials=";
  const start = html.indexOf(marker);
  if (start < 0) return null;
  const raw = html.slice(start + marker.length);
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(raw.slice(0, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function listingLinks(category: string, page: number): Promise<string[]> {
  const url = `https://xhamster.com/categories/${category}/shorts${
    page > 1 ? `?page=${page}` : ""
  }`;
  const html = await fetchText(url);
  const found = html.match(/https:\/\/xhamster\.com\/shorts\/[A-Za-z0-9-]+/g) || [];
  const seen = new Set<string>();
  const links: string[] = [];
  for (const u of found) {
    if (u.endsWith("/shorts")) continue;
    if (!seen.has(u)) {
      seen.add(u);
      links.push(u);
    }
  }
  return links;
}

function momentToReel(props: any): Reel | null {
  const h264: any[] = props?.sources?.standard?.h264 || [];
  const renditions = h264
    .filter((s) => /^\d+p$/.test(String(s?.quality || "")) && s?.url)
    .map((s) => ({ q: parseInt(String(s.quality), 10), url: String(s.url) }))
    .sort((a, b) => a.q - b.q);
  if (renditions.length === 0) return null;
  const hd =
    [...renditions].reverse().find((r) => r.q <= 720) || renditions[0];
  const sd = renditions.find((r) => r.q === 240) || renditions[0];

  // Orientation from the poster crop params (they follow the
  // video's aspect). Landscape moments are skipped — this feed is
  // portrait shorts only.
  const poster: string | null = props?.posterUrl || props?.thumbUrl || null;
  let width = 720;
  let height = 1280;
  const dims = poster ? /s\(w:(\d+),h:(\d+)\)/.exec(poster) : null;
  if (dims) {
    width = parseInt(dims[1], 10);
    height = parseInt(dims[2], 10);
    if (width >= height) return null;
  }

  const tags: any[] = Array.isArray(props?.tags) ? props.tags : [];
  const uploader = tags.find((t) => t?.isUploader);
  const publisher = props?.commentsTarget?.publisher || {};
  const userName =
    publisher?.name || uploader?.nameEn || uploader?.name || "xhamster";

  return {
    id: `xh${props.id}`,
    userName,
    avatar: uploader?.thumbUrl || publisher?.thumbUrl || null,
    videoUrl: hd.url,
    sdUrl: sd.url !== hd.url ? sd.url : renditions[0].url,
    poster,
    width,
    height,
    duration: typeof props?.duration === "number" ? props.duration : null,
    tags: tags
      .filter((t) => t?.isCategory || t?.isTag)
      .map((t) => String(t?.nameEn || t?.name || ""))
      .filter(Boolean)
      .slice(0, 6),
    views: typeof props?.views === "number" ? props.views : null,
    createdAt: typeof props?.created === "number" ? props.created : null,
    profileUrl: publisher?.pageUrl || uploader?.url || props?.pageURL || null,
    sourceUrl: props?.pageURL || null,
  };
}

const detailCache = new Map<string, { at: number; reel: Reel | null }>();

async function fetchReel(url: string): Promise<Reel | null> {
  const hit = detailCache.get(url);
  if (hit && Date.now() - hit.at < DETAIL_CACHE_MS) return hit.reel;
  let reel: Reel | null = null;
  try {
    const html = await fetchText(url);
    const data = parseInitials(html);
    const props =
      data?.layoutPage?.momentProps || data?.layoutPage?.firstMomentProps;
    if (props) reel = momentToReel(props);
  } catch {
    reel = null;
  }
  detailCache.set(url, { at: Date.now(), reel });
  return reel;
}

const pageCache = new Map<string, { at: number; data: FeedPage }>();

/** Collect up to PER_PAGE portrait reels from one category page. */
async function collectFrom(category: string, listPage: number): Promise<Reel[]> {
  let links = await listingLinks(category, listPage);
  if (links.length === 0 && listPage > 1) {
    // Past this category's end — wrap to its first page.
    links = await listingLinks(category, 1);
  }
  // Fetch detail pages in small parallel batches until enough
  // portrait reels are collected (or the scan limit is hit).
  const items: Reel[] = [];
  const scan = links.slice(0, DETAIL_SCAN_LIMIT);
  for (let i = 0; i < scan.length && items.length < PER_PAGE; i += 5) {
    const batch = await Promise.all(scan.slice(i, i + 5).map(fetchReel));
    for (const reel of batch) {
      if (reel && items.length < PER_PAGE) items.push(reel);
    }
  }
  return items;
}

export async function getShortsFeed(page: number): Promise<FeedPage> {
  const p = Math.max(1, page || 1);
  const cacheKey = `shorts:${p}`;
  const hit = pageCache.get(cacheKey);
  if (hit && Date.now() - hit.at < PAGE_CACHE_MS) return hit.data;

  const listPage = Math.floor((p - 1) / CATEGORIES.length) + 1;
  const startIdx = (p - 1) % CATEGORIES.length;
  // Rotate through the categories until one yields reels — a
  // category whose pages are exhausted (or whose details all fail)
  // must not end the feed while others still have shorts.
  let items: Reel[] = [];
  for (let k = 0; k < CATEGORIES.length; k++) {
    try {
      items = await collectFrom(CATEGORIES[(startIdx + k) % CATEGORIES.length], listPage);
    } catch {
      items = [];
    }
    if (items.length > 0) break;
  }

  const data: FeedPage = {
    items,
    page: p,
    pages: null,
    total: null,
    nextPage: p + 1,
  };
  // Never pin an empty page in the cache.
  if (items.length > 0) pageCache.set(cacheKey, { at: Date.now(), data });
  return data;
}
