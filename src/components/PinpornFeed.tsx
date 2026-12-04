"use client";

import ReelFeed from "./ReelFeed";
import { fetchPinpornPage } from "@/lib/pinporn";

// PinPorn is a live client-side source: ReelFeed loads each page
// straight from pin.porn's API through the relay Worker (see
// src/lib/pinporn.ts) instead of a route on this server.
export default function PinpornFeed() {
  return (
    <ReelFeed
      fetchPage={fetchPinpornPage}
      emptyText="No PinPorn reels found."
      freshMode
    />
  );
}
