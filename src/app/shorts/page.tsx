import ReelFeed from "@/components/ReelFeed";

export const dynamic = "force-dynamic";

export default function ShortsPage() {
  return (
    <main className="feed-page">
      <ReelFeed apiBase="/api/shorts" emptyText="No xHamster shorts found." freshMode />
    </main>
  );
}
