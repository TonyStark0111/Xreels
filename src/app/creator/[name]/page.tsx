import ReelFeed from "@/components/ReelFeed";

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

export default function CreatorPage({ params }: { params: { name: string } }) {
  const name = decodeURIComponent(params.name);
  return (
    <main className="feed-page">
      <div className="creator-heading">@{name}</div>
      <ReelFeed
        apiBase={`/api/creator?name=${encodeURIComponent(name)}`}
        emptyText={`No reels found for @${name}.`}
      />
    </main>
  );
}
