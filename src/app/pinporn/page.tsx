import PinpornFeed from "@/components/PinpornFeed";

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

export default function PinpornPage() {
  return (
    <main className="feed-page">
      <PinpornFeed />
    </main>
  );
}
