import ReelFeed from "@/components/ReelFeed";

export const dynamic = "force-dynamic";

export default function PinpornPage() {
  return (
    <main className="feed-page">
      <ReelFeed apiBase="/api/pinporn" emptyText="No PinPorn reels found." freshMode />
    </main>
  );
}
