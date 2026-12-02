import { NextRequest, NextResponse } from "next/server";
import { getFilms } from "@/lib/xdesix";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const page = Number(req.nextUrl.searchParams.get("page") || "1") || 1;
  try {
    const data = await getFilms(page);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300" },
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: "FILMS_UNAVAILABLE", message: String(e?.message || e) },
      { status: 502 },
    );
  }
}
