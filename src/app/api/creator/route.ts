import { NextRequest, NextResponse } from "next/server";
import { getCreatorFeed } from "@/lib/redgifs";

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const name = (sp.get("name") || "").trim();
  const page = Number(sp.get("page") || "1") || 1;
  if (!name) {
    return NextResponse.json({ error: "NAME_REQUIRED" }, { status: 400 });
  }
  try {
    const data = await getCreatorFeed(name, page);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: "CREATOR_UNAVAILABLE", message: String(e?.message || e) },
      { status: 502 },
    );
  }
}
