import ReelFeed from "@/components/ReelFeed";

export const dynamic = "force-dynamic";

export default function GifReelsPage() {
  return (
    <main className="feed-page">
      <ReelFeed apiBase="/api/gifreels" emptyText="No GifReels found." freshMode />
    </main>
  );
}
