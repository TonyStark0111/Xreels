import ReelFeed from "@/components/ReelFeed";

export const dynamic = "force-dynamic";

export default function DesiPage() {
  return (
    <main className="feed-page">
      <ReelFeed apiBase="/api/feed?q=desi&order=trending" emptyText="No Desi reels found." />
    </main>
  );
}
