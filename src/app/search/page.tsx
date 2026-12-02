import Link from "next/link";
import ReelFeed from "@/components/ReelFeed";
import { getNiches } from "@/lib/redgifs";

export const dynamic = "force-dynamic";

const POPULAR = [
  "Amateur",
  "Desi",
  "Indian",
  "Solo",
  "Big Tits",
  "Ass",
  "Blowjob",
  "Homemade",
  "MILF",
  "Teen",
  "Pussy",
  "Cum",
];

export default async function SearchPage({
  searchParams,
}: {
  searchParams: { q?: string };
}) {
  const q = (searchParams.q || "").trim();
  let niches: { id: string; name: string }[] = [];
  try {
    niches = (await getNiches(18)).map((n) => ({ id: n.id, name: n.name }));
  } catch {
    niches = [];
  }

  if (!q) {
    return (
      <main className="search-page">
        <h1 className="page-title">Search reels</h1>
        <form className="search-form" action="/search" method="get">
          <input
            className="search-input"
            type="search"
            name="q"
            placeholder="Search tags, e.g. desi, amateur…"
            autoComplete="off"
          />
          <button className="search-btn" type="submit">
            Search
          </button>
        </form>
        <h2 className="section-label">Popular tags</h2>
        <div className="chip-row">
          {POPULAR.map((tag) => (
            <Link key={tag} className="chip" href={`/search?q=${encodeURIComponent(tag)}`}>
              {tag}
            </Link>
          ))}
        </div>
        {niches.length > 0 && (
          <>
            <h2 className="section-label">Top niches</h2>
            <div className="chip-row">
              {niches.map((n) => (
                <Link
                  key={n.id}
                  className="chip"
                  href={`/search?q=${encodeURIComponent(n.name)}`}
                >
                  {n.name}
                </Link>
              ))}
            </div>
          </>
        )}
      </main>
    );
  }

  return (
    <main className="feed-page">
      <div className="creator-heading">
        Results for “{q}” — <Link href="/search">new search</Link>
      </div>
      <ReelFeed
        key={q}
        apiBase={`/api/feed?q=${encodeURIComponent(q)}&order=trending`}
        emptyText={`No reels found for “${q}”.`}
      />
    </main>
  );
}
