import { NextResponse } from "next/server";
import { getNiches } from "@/lib/redgifs";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const niches = await getNiches(24);
    return NextResponse.json(
      { niches },
      { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
    );
  } catch (e: any) {
    return NextResponse.json(
      { error: "NICHES_UNAVAILABLE", message: String(e?.message || e) },
      { status: 502 },
    );
  }
}
