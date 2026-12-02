import Link from "next/link";
import { getFilm } from "@/lib/xdesix";

export const dynamic = "force-dynamic";

export default async function BlueFilmWatchPage({
  params,
}: {
  params: { id: string };
}) {
  const film = await getFilm(params.id).catch(() => null);

  if (!film) {
    return (
      <main className="films-page">
        <p className="feed-status">Film not found.</p>
        <p>
          <Link href="/blue-films">← Back to Blue Films</Link>
        </p>
      </main>
    );
  }

  return (
    <main className="films-page">
      <p>
        <Link href="/blue-films">← Back to Blue Films</Link>
      </p>
      <h1 className="watch-title">{film.title}</h1>
      <div className="player-wrap">
        <iframe
          className="player-frame"
          src={film.embedUrl}
          title={film.title}
          allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-presentation"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
      <p className="page-sub">
        Player: official XDesiX embed. If the embed is blocked on your network,{" "}
        <a href={film.pageUrl} target="_blank" rel="noopener noreferrer">
          watch it on XDesiX
        </a>
        .
      </p>
    </main>
  );
}
