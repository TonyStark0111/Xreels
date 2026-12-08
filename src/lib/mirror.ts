import type { FeedPage } from "@/lib/types";

// ---------------------------------------------------------------------------
// Cross-deployment fallback ("mirror").
//
// Some upstreams refuse to talk to Cloudflare's shared egress IPs:
// RedGIFs answers 429 (rate limit) to every API call from a Pages
// worker, and xHamster serves Pages a bot page that parses to zero
// shorts. The same app also runs on Netlify, whose egress those
// upstreams accept, so when a direct feed fails or comes back empty
// the API routes ask the Netlify deployment for the same feed JSON.
//
// Loop safety: mirror requests carry an `x-xreels-mirror` header and
// a route never falls back when that header is present, so a mirror
// call can never trigger another mirror call. On Netlify itself the
// fallback is therefore just one harmless self-request, and only on
// the failure path.
// ---------------------------------------------------------------------------

const MIRROR_BASE = (
  process.env.XREELS_MIRROR_BASE || "https://xreels-wujx.netlify.app"
).replace(/\/+$/, "");

export const MIRROR_HEADER = "x-xreels-mirror";

const UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

export function isMirrorRequest(req: Request): boolean {
  return req.headers.get(MIRROR_HEADER) !== null;
}

/**
 * Ask the mirror deployment for a feed page. Returns null on any
 * failure, non-200, or an empty page — the caller then keeps its
 * original result/error.
 */
export async function mirrorFeedPage(path: string): Promise<FeedPage | null> {
  try {
    const res = await fetch(`${MIRROR_BASE}${path}`, {
      headers: {
        "User-Agent": UA,
        Accept: "application/json",
        [MIRROR_HEADER]: "1",
      },
      next: { revalidate: 0 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as FeedPage;
    if (!data || !Array.isArray(data.items) || data.items.length === 0) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}
