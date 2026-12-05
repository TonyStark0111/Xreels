import type { Metadata, Viewport } from "next";
import "./globals.css";
import AgeGate from "@/components/AgeGate";
import TopBar from "@/components/TopBar";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export const metadata: Metadata = {
  title: `${SITE_NAME} — Adult Reels`,
  description: `${SITE_NAME} — ${SITE_TAGLINE} Watch adult reels. Free to browse, 18+ only.`,
  manifest: "/manifest.webmanifest",
  // RedGIFs' CDN 403s any request whose Referer is this site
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
  // HilltopAds site-ownership verification (meta-tag method; the
  // verification file /3e02eaa358c0eed0c36b.txt is also in place).
  other: {
    "3e02eaa358c0eed0c36be70d05bc5876fd65a5c9":
      "3e02eaa358c0eed0c36be70d05bc5876fd65a5c9",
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
