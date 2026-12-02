import type { Film, FilmDetail, FilmPage } from "./types";

// ---------------------------------------------------------------------------
// XDesiX (https://xdesix.com) — a KVS (Kernel Video Sharing) tube site.
// Catalogue + metadata are parsed from its server-rendered listing pages
// (same pattern as the FreepClone scrapers). Playback uses the site's
// official KVS embed URL, https://xdesix.com/embed/<id>, inside a
// sandboxed iframe. This site hosts nothing.
//
// Verified live 2026-12-03:
//  - Listing pages: /new/ is page 1, /new/<n>/ paginates (107 pages).
//  - Item HTML carries /videos/<id>/<slug>/, a title attribute, the KVS
//    thumbnail /contents/videos_screenshots/<bucket>/<id>/248x140/1.jpg
//    and a <span class="duration">m:ss</span>.
//  - /embed/<id> answers HTTP 200 with the video's own title/canonical.
//    From some networks the embed player itself answers "You are not
//    allowed to watch this video" (upstream network restriction, the
//    same class as FreePorn.GG/FreshPorno embeds) — the watch page
//    therefore also links out to the film's page on XDesiX.
// ---------------------------------------------------------------------------

const BASE = "https://xdesix.com";
const UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 8) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

const cache = new Map<string, { at: number; data: any }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

async function fetchHtml(url: string): Promise<string> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data as string;
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`XDesiX HTTP ${res.status} for ${url}`);
  const html = await res.text();
  cache.set(url, { at: Date.now(), data: html });
  return html;
}

const ITEM_RE =
  /<a href="https:\/\/xdesix\.com\/videos\/(\d+)\/([^"/]+)\/" title="([^"]*)"[^>]*>([\s\S]{0,2200}?)<\/a>/g;
const THUMB_RE = /data-original="(https:\/\/xdesix\.com\/contents\/videos_screenshots\/[^"]+)"/;
const DURATION_RE = /<span class="duration">([^<]+)<\/span>/;

export function parseFilms(html: string): Film[] {
  const films: Film[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  ITEM_RE.lastIndex = 0;
  while ((m = ITEM_RE.exec(html)) !== null) {
    const [, id, slug, rawTitle, body] = m;
    if (seen.has(id)) continue;
    seen.add(id);
    const thumb = body.match(THUMB_RE)?.[1];
    if (!thumb) continue;
    films.push({
      id,
      slug,
      title: decodeEntities(rawTitle),
      thumb,
      duration: body.match(DURATION_RE)?.[1]?.trim() ?? null,
      pageUrl: `${BASE}/videos/${id}/${slug}/`,
      embedUrl: `${BASE}/embed/${id}`,
    });
  }
  return films;
}

export async function getFilms(page = 1): Promise<FilmPage> {
  const p = Math.max(1, page);
  const url = p === 1 ? `${BASE}/new/` : `${BASE}/new/${p}/`;
  const html = await fetchHtml(url);
  const items = parseFilms(html);
  return { items, page: p, nextPage: items.length > 0 ? p + 1 : null };
}

export async function getFilm(id: string): Promise<FilmDetail | null> {
  if (!/^\d+$/.test(id)) return null;
  // Find it on the first listing pages if possible (gives slug + thumb).
  for (let p = 1; p <= 3; p++) {
    const { items } = await getFilms(p);
    const found = items.find((f) => f.id === id);
    if (found) {
      return {
        ...found,
        preview: `${BASE}/contents/videos_screenshots/${
          Math.floor(Number(id) / 1000) * 1000
        }/${id}/preview.jpg`,
      };
    }
  }
  // Fall back to the embed page's own metadata (title + og:image).
  const html = await fetchHtml(`${BASE}/embed/${id}`);
  const title =
    html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ||
    html.match(/<title>([^<]*)<\/title>/)?.[1];
  if (!title) return null;
  const preview =
    html.match(/<meta property="og:image" content="([^"]*)"/)?.[1] ?? null;
  const canonical =
    html.match(/<link href="(https:\/\/xdesix\.com\/videos\/[^"]+)" rel="canonical"/)?.[1] ||
    `${BASE}/videos/${id}/`;
  const slug = canonical.split("/")[5] || "";
  return {
    id,
    slug,
    title: decodeEntities(title),
    thumb: preview || "",
    duration: null,
    pageUrl: canonical,
    embedUrl: `${BASE}/embed/${id}`,
    preview,
  };
}
