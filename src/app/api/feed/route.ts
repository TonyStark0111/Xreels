import { NextRequest, NextResponse } from "next/server";
import { getFeed, type FeedOrder } from "@/lib/redgifs";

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
  try {
    const data = await getFeed({ q, order, page });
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
    return NextResponse.json(
      { error: "FEED_UNAVAILABLE", message: String(e?.message || e) },
      { status: 502 },
    );
  }
}
