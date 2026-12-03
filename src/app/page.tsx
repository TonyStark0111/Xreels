import ReelFeed from "@/components/ReelFeed";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return (
    <main className="feed-page">
      <ReelFeed apiBase="/api/feed?order=trending" freshMode />
    </main>
  );
}
