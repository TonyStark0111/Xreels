import { NextResponse } from "next/server";
import { getPinpornFeed } from "@/lib/pinporn";

export const dynamic = "force-dynamic";

// PinPorn feed. The upstream API already randomises every call;
// items are shuffled per response like the other feeds, and
// no-store keeps the CDN from pinning one order for everyone.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") || 1) || 1);
  try {
    const data = await getPinpornFeed(page);
    const items = [...data.items];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return NextResponse.json(
      { ...data, items },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "pinporn_upstream_failed",
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
