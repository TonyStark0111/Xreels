import { NextRequest, NextResponse } from "next/server";
import { getFeed, type FeedOrder } from "@/lib/redgifs";
import { isMirrorRequest, mirrorFeedPage } from "@/lib/mirror";

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") || undefined;
  const orderRaw = sp.get("order") || "trending";
  const order: FeedOrder =
    orderRaw === "latest" || orderRaw === "best" ? orderRaw : "trending";
  const page = Number(sp.get("page") || "1") || 1;
  // Cross-deployment fallback (see src/lib/mirror.ts): RedGIFs
  // rate-limits Cloudflare's egress IPs (429), so on Pages the
  // direct call throws and the Netlify deployment answers instead.
  const tryMirror = async (): Promise<NextResponse | null> => {
    if (isMirrorRequest(req)) return null;
    const qs = new URLSearchParams({ order, page: String(page) });
    if (q) qs.set("q", q);
    const mirrored = await mirrorFeedPage(`/api/feed?${qs.toString()}`);
    return mirrored
      ? NextResponse.json(mirrored, {
          headers: { "Cache-Control": "no-store" },
        })
      : null;
  };
  try {
    const data = await getFeed({ q, order, page });
    if (data.items.length === 0) {
      const mirrored = await tryMirror();
      if (mirrored) return mirrored;
    }
    // Shuffle every response: RedGIFs trending is deterministic, so
    // without this every visitor sees the same reels in the same
    // order on every visit. no-store so the CDN never pins one
    // shuffled order for everyone.
    const items = [...data.items];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return NextResponse.json(
      { ...data, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e: any) {
    const mirrored = await tryMirror();
    if (mirrored) return mirrored;
    return NextResponse.json(
      { error: "FEED_UNAVAILABLE", message: String(e?.message || e) },
      { status: 502 },
    );
  }
}
