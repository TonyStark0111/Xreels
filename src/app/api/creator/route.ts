import { NextRequest, NextResponse } from "next/server";
import { getCreatorFeed } from "@/lib/redgifs";
import { isMirrorRequest, mirrorFeedPage } from "@/lib/mirror";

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
  // Cross-deployment fallback (see src/lib/mirror.ts) for the
  // Cloudflare deployment, where RedGIFs rate-limits the egress IPs.
  const tryMirror = async (): Promise<NextResponse | null> => {
    if (isMirrorRequest(req)) return null;
    const mirrored = await mirrorFeedPage(
      `/api/creator?name=${encodeURIComponent(name)}&page=${page}`,
    );
    return mirrored
      ? NextResponse.json(mirrored, {
          headers: {
            "Cache-Control":
              "public, s-maxage=60, stale-while-revalidate=120",
          },
        })
      : null;
  };
  try {
    const data = await getCreatorFeed(name, page);
    if (data.items.length === 0) {
      const mirrored = await tryMirror();
      if (mirrored) return mirrored;
    }
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" },
    });
  } catch (e: any) {
    const mirrored = await tryMirror();
    if (mirrored) return mirrored;
    return NextResponse.json(
      { error: "CREATOR_UNAVAILABLE", message: String(e?.message || e) },
      { status: 502 },
    );
  }
}
