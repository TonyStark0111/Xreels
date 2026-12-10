import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

// xHamster full-video resolver: GET /api/xhvideo?slug=<video-slug>
// Returns the video's metadata + per-quality HLS streams as JSON.
//
// Why this lives here: xHamster withholds its HLS stream template
// from Cloudflare's egress IPs (full page, no streams) and rate-limits
// them (503s), so FreepClone — hosted on Cloudflare Pages — cannot
// resolve Source 04 streams itself. This deployment runs on Netlify,
// whose network xHamster serves normally, so FreepClone falls back to
// this endpoint when its own extraction comes up empty. On the Pages
// copy of THIS site the endpoint simply returns no streams, which is
// fine: FreepClone only ever calls the Netlify deployment's copy.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const XH_BASES = ["https://xhamster.com", "https://xhamster2.com", "https://xhamster.desi"];

interface StreamOption {
  label: string;
  url: string;
}

function first(html: string, re: RegExp): string | undefined {
  const m = html.match(re);
  return m ? m[1] : undefined;
}
function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
function cleanText(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}
function fmtSeconds(total: number | undefined): string | undefined {
  if (!total || total <= 0) return undefined;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

function xhStreamsFromHtml(html: string): { tpl: string; streams: StreamOption[] } | null {
  const plainHtml = html.replace(/\\\//g, "/").replace(/\\u002[fF]/g, "/");
  const tplRaw = first(plainHtml, /(https:\/\/[^\s"'\\]+\.xhcdn\.com\/[^\s"'\\]+?\.m3u8)/);
  if (!tplRaw || !tplRaw.includes("_TPL_")) return null;
  const multi = /multi=([^/]+)/.exec(tplRaw)?.[1] ?? "";
  const seenQ = new Set<string>();
  const opts: StreamOption[] = [];
  for (const part of multi.split(",")) {
    // The token after the dimensions is the exact string that replaces
    // _TPL_ in the URL. Usually a plain "480p", but some CDN assignments
    // suffix it ("480p.7700b") — those URLs are valid too (verified
    // 2026-12-10), so keep the raw token for the URL and the plain
    // \d+p part as the display label.
    const rawLabel = part.split(":")[1]?.trim();
    const label = rawLabel?.match(/^(\d+p)/)?.[1];
    if (!rawLabel || !label || seenQ.has(label)) continue;
    seenQ.add(label);
    opts.push({ label, url: tplRaw.replace("_TPL_", rawLabel) });
  }
  opts.sort((a, b) => parseInt(a.label) - parseInt(b.label));
  return opts.length ? { tpl: tplRaw, streams: opts } : null;
}

async function xhPlaylistOk(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) return false;
    const text = await res.text();
    return text.startsWith("#EXTM3U");
  } catch {
    return false;
  }
}

interface XhThumb {
  id?: number;
  title?: string;
  duration?: number;
  views?: number;
  pageURL?: string;
  thumbURL?: string;
}
function extractJsonArray(html: string, marker: string): unknown[] | null {
  const i = html.indexOf(marker);
  if (i < 0) return null;
  const start = html.indexOf("[", i);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let j = start; j < html.length; j++) {
    const c = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) {
        try {
          const v = JSON.parse(html.slice(start, j + 1));
          return Array.isArray(v) ? v : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}
function parseRelated(html: string, selfSlug: string) {
  const arr = extractJsonArray(html, '"videoThumbProps"') as XhThumb[] | null;
  if (!arr) return [];
  const out: { slug: string; title: string; thumb: string; duration?: string; views?: string }[] = [];
  const seen = new Set<string>();
  for (const it of arr) {
    if (!it.pageURL || !it.thumbURL) continue;
    const slug = it.pageURL.split("/videos/")[1]?.replace(/\/$/, "");
    if (!slug || slug === selfSlug || seen.has(slug)) continue;
    seen.add(slug);
    out.push({
      slug,
      title: cleanText(it.title || slug.replace(/-/g, " ")),
      thumb: it.thumbURL,
      duration: fmtSeconds(it.duration),
      views: it.views != null ? it.views.toLocaleString("en-US") : undefined,
    });
    if (out.length >= 24) break;
  }
  return out;
}

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") || "";
  if (!slug || slug.length > 300) {
    return NextResponse.json({ error: "slug required" }, { status: 400 });
  }
  // Same fetch dance as FreepClone's own resolver: cycle the xHamster
  // hosts across up to 4 attempts (intermittent ~34 KB rate-limit
  // shells), prefer a portable stream template (hash+expiry, plays
  // from any network), keep an IP-bound /data= template only as a
  // last resort.
  let html = "";
  let portable: StreamOption[] | undefined;
  let bound: StreamOption[] | undefined;
  let fetched = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const url = `${XH_BASES[attempt % XH_BASES.length]}/videos/${slug}`;
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
        redirect: "follow",
      });
      if (!res.ok) continue;
      html = await res.text();
      fetched = true;
    } catch {
      continue;
    }
    const found = xhStreamsFromHtml(html);
    if (!found) {
      if (html.length >= 60_000 || html.includes("videoModel")) break;
      continue;
    }
    if (found.tpl.includes("/data=")) {
      bound = bound ?? found.streams;
      continue;
    }
    portable = found.streams;
    const check = found.streams.find((s) => s.label === "480p") ?? found.streams[found.streams.length - 1];
    if (await xhPlaylistOk(check.url)) break;
  }
  if (!fetched) {
    return NextResponse.json({ error: "upstream unreachable" }, { status: 502 });
  }
  const title = cleanText(first(html, /<meta property="og:title" content="([^"]+)"/) || slug.replace(/-/g, " "));
  const thumb = first(html, /<meta property="og:image" content="([^"]+)"/) || "";
  let description: string | undefined;
  const descRaw = first(html, /"description":"((?:[^"\\]|\\.)*)"/);
  if (descRaw) {
    try {
      description = JSON.parse(`"${descRaw}"`) as string;
    } catch {
      description = decodeEntities(descRaw);
    }
  }
  if (!description) {
    description = decodeEntities(first(html, /<meta name="description" content="([^"]*)"/) || "").trim() || undefined;
  }
  const durSec = first(html, /"duration":(\d+)/);
  const viewsRaw = first(html, /"views":(\d+)/);
  const cats: { slug: string; name: string }[] = [];
  const seenCat = new Set<string>();
  const catRe = /href="https:\/\/[a-z0-9.-]+\/categories\/([a-z0-9-]+)"/g;
  let cm: RegExpExecArray | null;
  while ((cm = catRe.exec(html)) !== null) {
    if (seenCat.has(cm[1])) continue;
    seenCat.add(cm[1]);
    cats.push({ slug: cm[1], name: cm[1].replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) });
    if (cats.length >= 12) break;
  }
  return NextResponse.json(
    {
      slug,
      title,
      thumb,
      duration: fmtSeconds(durSec ? Number(durSec) : undefined),
      views: viewsRaw ? Number(viewsRaw).toLocaleString("en-US") : undefined,
      description,
      categories: cats,
      streams: portable ?? bound ?? [],
      related: parseRelated(html, slug),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
