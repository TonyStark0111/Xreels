import type { Metadata, Viewport } from "next";
import "./globals.css";
import AgeGate from "@/components/AgeGate";
import TopBar from "@/components/TopBar";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export const metadata: Metadata = {
  title: `${SITE_NAME} — Adult Reels`,
  description: `${SITE_NAME} — ${SITE_TAGLINE} Watch adult reels. Free to browse, 18+ only.`,
  manifest: "/manifest.webmanifest",
  // RedGIFs / XDesiX CDNs 403 any request whose Referer is this site
  // (hotlink protection) — verified live. Sending no referrer at all
  // makes videos, posters, avatars and thumbs load.
  referrer: "no-referrer",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: SITE_NAME,
  },
};

export const viewport: Viewport = {
  themeColor: "#070708",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <TopBar />
        <AgeGate />
        {children}
      </body>
    </html>
  );
}
