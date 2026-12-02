import type { FeedPage, Reel } from "./types";

// ---------------------------------------------------------------------------
// RedGIFs public API client (server-side only).
//
// Flow: GET /v2/auth/temporary returns a token with NO key or signup.
// The token is bound to the exact User-Agent used to request it, so ONE
// fixed realistic UA string is used for the token request and every API
// call, the token is cached until near expiry, and a 401 / WrongSender
// response triggers one fresh-token retry.
//
// Search parameter note (verified live 2026-12-03): the legacy
// `search_text` parameter is now IGNORED by RedGIFs — it returns the
// global feed for any query. The working filter is `tags` (comma = AND)
// together with `type=g`.
// ---------------------------------------------------------------------------

const API = "https://api.redgifs.com/v2";
const UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 8) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

let cachedToken: string | null = null;
let tokenFetchedAt = 0;
const TOKEN_TTL_MS = 20 * 60 * 60 * 1000; // temporary tokens live ~24h

async function fetchToken(): Promise<string> {
  const res = await fetch(`${API}/auth/temporary`, {
    headers: { "User-Agent": UA },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`RedGIFs auth failed: HTTP ${res.status}`);
  const data = (await res.json()) as { token?: string };
  if (!data.token) throw new Error("RedGIFs auth returned no token");
  cachedToken = data.token;
  tokenFetchedAt = Date.now();
  return data.token;
}

async function getToken(force = false): Promise<string> {
  if (!force && cachedToken && Date.now() - tokenFetchedAt < TOKEN_TTL_MS) {
    return cachedToken;
  }
  return fetchToken();
}

async function apiGet(path: string): Promise<any> {
  // RedGIFs binds each temporary token to the requesting IP address
  // ("WrongSender" 401s). Hosts whose egress IP rotates between the
  // token request and the API call therefore see intermittent 401s even
  // with the correct UA — a fresh token + retry usually lands on a
  // matching egress, so retry up to 5 times before giving up.
  let lastStatus = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const token = await getToken(attempt > 0);
    const res = await fetch(`${API}${path}`, {
      headers: { "User-Agent": UA, Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (res.status === 401) {
      lastStatus = res.status;
      cachedToken = null; // WrongSender / expired — refresh and retry
      continue;
    }
    if (!res.ok) throw new Error(`RedGIFs API HTTP ${res.status} for ${path}`);
    return res.json();
  }
  throw new Error(`RedGIFs API HTTP ${lastStatus} for ${path} after token refreshes`);
}

// Short in-memory page cache so swiping back / repeat visitors don't
// hammer the upstream API. Keyed by the full request path.
const pageCache = new Map<string, { at: number; data: any }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

async function apiGetCached(path: string): Promise<any> {
  const hit = pageCache.get(path);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  const data = await apiGet(path);
  pageCache.set(path, { at: Date.now(), data });
  return data;
}

interface RawGif {
  id: string;
  userName: string;
  urls?: {
    hd?: string;
    sd?: string;
    poster?: string;
    thumbnail?: string;
    vthumbnail?: string;
  };
  width?: number;
  height?: number;
  duration?: number;
  tags?: string[];
  views?: number;
  createDate?: number;
}

function toFeedPage(data: any, page: number): FeedPage {
  const users: any[] = Array.isArray(data?.users) ? data.users : [];
  const avatars = new Map<string, string>();
  for (const u of users) {
    const name = String(u?.username || u?.name || "").toLowerCase();
    if (name && u?.profileImageUrl) avatars.set(name, u.profileImageUrl);
  }
  const gifs: RawGif[] = Array.isArray(data?.gifs) ? data.gifs : [];
  const items: Reel[] = gifs
    .filter((g) => g?.urls?.hd || g?.urls?.sd)
    .map((g) => ({
      id: g.id,
      userName: g.userName || "",
      avatar: avatars.get((g.userName || "").toLowerCase()) ?? null,
      videoUrl: g.urls!.hd || g.urls!.sd!,
      sdUrl: g.urls!.sd ?? null,
      poster: g.urls!.poster || g.urls!.thumbnail || null,
      width: g.width || 0,
      height: g.height || 0,
      duration: typeof g.duration === "number" ? g.duration : null,
      tags: Array.isArray(g.tags) ? g.tags.slice(0, 6) : [],
      views: typeof g.views === "number" ? g.views : null,
      createdAt: typeof g.createDate === "number" ? g.createDate : null,
    }));
  // Vertical reels first (stable — keeps upstream order inside each group).
  items.sort((a, b) => {
    const av = a.height > a.width ? 0 : 1;
    const bv = b.height > b.width ? 0 : 1;
    return av - bv;
  });
  const pages = typeof data?.pages === "number" ? data.pages : null;
  return {
    items,
    page,
    pages,
    total: typeof data?.total === "number" ? data.total : null,
    nextPage: pages === null || page < pages ? page + 1 : null,
  };
}

export type FeedOrder = "trending" | "latest" | "best";

export async function getFeed(opts: {
  q?: string;
  order?: FeedOrder;
  page?: number;
  count?: number;
}): Promise<FeedPage> {
  const page = Math.max(1, opts.page || 1);
  const count = Math.min(40, Math.max(1, opts.count || 30));
  const order = opts.order || "trending";
  const params = new URLSearchParams({
    type: "g",
    order,
    count: String(count),
    page: String(page),
  });
  const q = (opts.q || "").trim();
  if (q) params.set("tags", q.replace(/\s+/g, ","));
  const data = await apiGetCached(`/gifs/search?${params.toString()}`);
  return toFeedPage(data, page);
}

export async function getCreatorFeed(
  userName: string,
  page = 1,
  count = 30,
): Promise<FeedPage> {
  const name = encodeURIComponent(userName.replace(/^@/, "").trim());
  const params = new URLSearchParams({
    order: "latest",
    count: String(Math.min(40, Math.max(1, count))),
    page: String(Math.max(1, page)),
  });
  const data = await apiGetCached(`/users/${name}/search?${params.toString()}`);
  return toFeedPage(data, Math.max(1, page));
}

export interface Niche {
  id: string;
  name: string;
  gifs: number;
}

export async function getNiches(count = 24): Promise<Niche[]> {
  const data = await apiGetCached(`/niches?count=${count}&page=1`);
  const list: any[] = Array.isArray(data?.niches) ? data.niches : [];
  return list
    .filter((n) => n?.id && n?.name)
    .map((n) => ({
      id: String(n.id),
      name: String(n.name),
      gifs: typeof n.gifs === "number" ? n.gifs : 0,
    }));
}
