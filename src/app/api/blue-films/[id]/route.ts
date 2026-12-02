import { NextResponse } from "next/server";
import { getFilm } from "@/lib/xdesix";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const film = await getFilm(params.id);
    if (!film) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
    return NextResponse.json(film, {
      headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=300" },
    });
  } catch (e: any) {
    return NextResponse.json(
      { error: "FILM_UNAVAILABLE", message: String(e?.message || e) },
      { status: 502 },
    );
  }
}
