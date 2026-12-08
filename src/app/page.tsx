import ReelFeed from "@/components/ReelFeed";

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

export default function HomePage() {
  return (
    <main className="feed-page">
      <ReelFeed apiBase="/api/feed?order=trending" freshMode />
    </main>
  );
}
