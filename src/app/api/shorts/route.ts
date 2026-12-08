import { NextResponse } from "next/server";
import { getShortsFeed } from "@/lib/xhamster";
import { isMirrorRequest, mirrorFeedPage } from "@/lib/mirror";

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

// xHamster Shorts feed (portrait moments only). Items are shuffled
// per response like the home feed, and no-store keeps the CDN from
// pinning one order for everyone.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  try {
    const data = await getShortsFeed(page);
    // Cross-deployment fallback (see src/lib/mirror.ts): xHamster
    // bot-blocks Cloudflare's egress IPs, so on Pages every
    // category parses empty and the Netlify deployment answers.
    if (data.items.length === 0 && !isMirrorRequest(req)) {
      const mirrored = await mirrorFeedPage(`/api/shorts?page=${page}`);
      if (mirrored) {
        return NextResponse.json(mirrored, {
          headers: { "Cache-Control": "no-store" },
        });
      }
    }
    const items = [...data.items];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return NextResponse.json(
      { ...data, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    if (!isMirrorRequest(req)) {
      const mirrored = await mirrorFeedPage(`/api/shorts?page=${page}`);
      if (mirrored) {
        return NextResponse.json(mirrored, {
          headers: { "Cache-Control": "no-store" },
        });
      }
    }
    return NextResponse.json(
      { error: "shorts_upstream_failed" },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
