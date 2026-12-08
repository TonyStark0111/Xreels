import type { FeedPage, Reel } from "./types";

// ---------------------------------------------------------------------------
// GifReels (gifreels.com) — scraped listings, no API key.
//
// Despite the name, its "GIF" posts are real MP4 videos with
// sound (the site's own data flags hasAudio). Everything needed
// is deterministic or in the listing page itself:
// - Listing pages (/, /new, /explore; ?page=N, 12 posts each,
//   deep pagination) render a grid whose items carry the post
//   uid, poster, real width/height and title; the page's Astro
//   island payload adds views, createdAt, author and tags.
// - Media: https://p5rn.com/cdn/storage/production/gifreels/
//   post/<uid>/gif.mp4 — plays openly (verified 206 video/mp4,
//   no referer), small files (~0.7 MB sample). Single rendition,
//   so sdUrl stays null. Poster: …/post/<uid>/poster-240.webp.
// ---------------------------------------------------------------------------

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const SECTIONS = ["/", "/new", "/explore"];
const PAGE_CACHE_MS = 30 * 60 * 1000;

function unescapeHtml(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');
}

interface GridItem {
  uid: string;
  poster: string;
  width: number;
  height: number;
  title: string;
}

function parseGrid(html: string): GridItem[] {
  const items: GridItem[] = [];
  const seen = new Set<string>();
  const blockRe =
    /<a href="\/gif\/([A-Za-z0-9_-]+)">([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null) {
    const uid = m[1];
    const block = m[2];
    if (seen.has(uid) || !block.includes("grid-item-poster")) continue;
    const img = /<img[^>]*src="(https:\/\/p5rn\.com\/[^"]+)"[^>]*>/.exec(block);
    if (!img) continue;
    const imgTag = img[0];
    const w = /width="(\d+)"/.exec(imgTag);
    const h = /height="(\d+)"/.exec(imgTag);
    const t = /<p class="grid-item-title[^"]*"[^>]*>([^<]*)<\/p>/.exec(block);
    seen.add(uid);
    items.push({
      uid,
      poster: img[1],
      width: w ? parseInt(w[1], 10) : 720,
      height: h ? parseInt(h[1], 10) : 1280,
      title: t ? unescapeHtml(t[1].trim()) : "",
    });
  }
  return items;
}

/** Best-effort enrichment from the page's devalue island payload. */
function enrich(
  html: string,
  uid: string,
): { views: number | null; createdAt: number | null; author: string | null; tags: string[] } {
  const out = { views: null as number | null, createdAt: null as number | null, author: null as string | null, tags: [] as string[] };
  const u = html.replace(/&quot;/g, '"');
  const marker = `"uid":[0,"${uid}"]`;
  const start = u.indexOf(marker);
  if (start < 0) return out;
  // The window ends where the NEXT post object begins (its
  // "id":…,"uid":… signature) — the author's own "uid" field
  // sits inside this post's object and must not cut it short.
  const rest = u.slice(start + marker.length);
  const nextPost = /"id":\[0,\d+\],"uid":\[0,"/.exec(rest);
  const win = nextPost
    ? u.slice(start, start + marker.length + nextPost.index)
    : u.slice(start, start + 3000);
  const views = /"views":\[0,(\d+)\]/.exec(win);
  if (views) out.views = parseInt(views[1], 10);
  const created = /"createdAt":\[0,"([^"]+)"\]/.exec(win);
  if (created) {
    const ts = Date.parse(created[1]);
    if (!Number.isNaN(ts)) out.createdAt = Math.floor(ts / 1000);
  }
  const author = /"author":\[0,\{[\s\S]{0,600}?"name":\[0,"([^"]+)"\]/.exec(win);
  if (author) out.author = author[1];
  const tagsStart = win.indexOf('"tags":[1,[');
  if (tagsStart >= 0) {
    const tagWin = win.slice(tagsStart, tagsStart + 1600);
    const names = tagWin.match(/"name":\[0,"([^"]+)"\]/g) || [];
    out.tags = names
      .map((s) => s.replace(/"name":\[0,"/, "").replace(/"\]$/, ""))
      .filter(Boolean)
      .slice(0, 6);
  }
  return out;
}

async function fetchSection(section: string, listPage: number): Promise<Reel[]> {
  const url = `https://gifreels.com${section}?page=${listPage}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html" },
    redirect: "follow",
    // Scraped listings must never come from Next's fetch cache —
    // a single bad upstream response would otherwise be served
    // for every visitor until it expires.
    next: { revalidate: 0 },
  });
  if (!res.ok) throw new Error(`gifreels HTTP ${res.status}`);
  const html = await res.text();

  return parseGrid(html).map((g) => {
    const extra = enrich(html, g.uid);
    const postUrl = `https://gifreels.com/gif/${g.uid}`;
    return {
      id: `gr${g.uid}`,
      userName: extra.author || g.title || "gifreels",
      avatar: null,
      videoUrl: `https://p5rn.com/cdn/storage/production/gifreels/post/${g.uid}/gif.mp4`,
      sdUrl: null,
      poster: g.poster,
      width: g.width,
      height: g.height,
      duration: null,
      tags: extra.tags,
      views: extra.views,
      createdAt: extra.createdAt,
      profileUrl: postUrl,
      sourceUrl: postUrl,
    };
  });
}

const pageCache = new Map<string, { at: number; data: FeedPage }>();

export async function getGifreelsFeed(page: number): Promise<FeedPage> {
  const p = Math.max(1, page || 1);
  const cacheKey = `gifreels:${p}`;
  const hit = pageCache.get(cacheKey);
  if (hit && Date.now() - hit.at < PAGE_CACHE_MS) return hit.data;

  const listPage = Math.floor((p - 1) / SECTIONS.length) + 1;
  const startIdx = (p - 1) % SECTIONS.length;
  // Some sections can come back without a parseable grid from
  // some networks (the homepage did from Netlify's egress while
  // /new and /explore worked) — fall through to the next section
  // rather than serving an empty page.
  let items: Reel[] = [];
  let lastErr: unknown = null;
  for (let k = 0; k < SECTIONS.length; k++) {
    try {
      items = await fetchSection(SECTIONS[(startIdx + k) % SECTIONS.length], listPage);
    } catch (e) {
      lastErr = e;
    }
    if (items.length > 0) break;
  }
  if (items.length === 0 && listPage > 1) {
    // Past the end of every section's pagination — wrap back to
    // the first listing page so the feed never runs dry.
    for (let k = 0; k < SECTIONS.length; k++) {
      try {
        items = await fetchSection(SECTIONS[k], 1);
      } catch (e) {
        lastErr = e;
      }
      if (items.length > 0) break;
    }
  }
  if (items.length === 0 && lastErr) throw lastErr;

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
