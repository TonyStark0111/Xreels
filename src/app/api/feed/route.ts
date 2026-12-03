import { NextRequest, NextResponse } from "next/server";
import { getFeed, type FeedOrder } from "@/lib/redgifs";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const q = sp.get("q") || undefined;
  const orderRaw = sp.get("order") || "trending";
  const order: FeedOrder =
    orderRaw === "latest" || orderRaw === "best" ? orderRaw : "trending";
  const page = Number(sp.get("page") || "1") || 1;
  try {
    const data = await getFeed({ q, order, page, count: 40 });
    // Shorts-type only: portrait (vertical) reels of 60 seconds or
    // under — no landscape clips, no long compilations. Items with
    // no duration on record are kept. The client auto-loads further
    // pages, so a thinner filtered page is fine.
    const shorts = data.items.filter(
      (r) =>
        r.height > r.width && (r.duration === null || r.duration <= 60),
    );
    // Shuffle every response: RedGIFs trending is deterministic, so
    // without this every visitor sees the same reels in the same
    // order on every visit. no-store so the CDN never pins one
    // shuffled order for everyone.
    const items = [...shorts];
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
