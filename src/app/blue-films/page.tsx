import Link from "next/link";
import { getFilms } from "@/lib/xdesix";
import type { Film } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function BlueFilmsPage({
  searchParams,
}: {
  searchParams: { page?: string };
}) {
  const page = Math.max(1, Number(searchParams.page || "1") || 1);
  let films: Film[] = [];
  let error: string | null = null;
  try {
    films = (await getFilms(page)).items;
  } catch (e: any) {
    error = String(e?.message || e);
  }

  return (
    <main className="films-page">
      <h1 className="page-title">Blue Films</h1>
      <p className="page-sub">Long films from XDesiX. Playback uses the official XDesiX embed.</p>
      {error && <p className="feed-status">Films are temporarily unavailable. Try again in a moment.</p>}
      {!error && films.length === 0 && <p className="feed-status">No films on this page.</p>}
      <div className="film-grid">
        {films.map((film) => (
          <Link key={film.id} href={`/blue-films/${film.id}`} className="film-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="film-thumb" src={film.thumb} alt={film.title} loading="lazy" referrerPolicy="no-referrer" />
            {film.duration && <span className="film-duration">{film.duration}</span>}
            <span className="film-title">{film.title}</span>
          </Link>
        ))}
      </div>
      <div className="pager">
        {page > 1 ? (
          <Link className="pager-btn" href={`/blue-films?page=${page - 1}`}>
            ← Prev
          </Link>
        ) : (
          <span className="pager-btn is-disabled">← Prev</span>
        )}
        <span className="pager-page">Page {page}</span>
        {films.length > 0 ? (
          <Link className="pager-btn" href={`/blue-films?page=${page + 1}`}>
            Next →
          </Link>
        ) : (
          <span className="pager-btn is-disabled">Next →</span>
        )}
      </div>
    </main>
  );
}
