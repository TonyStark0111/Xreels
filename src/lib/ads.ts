// ---------------------------------------------------------------------------
// In-feed ad slides — the xreel.app pattern: the feed is a list of
// slides, and after every AD_EVERY_N reels one slide is an ad.
//
// The slot is provider-agnostic. AD_MODE picks what fills it:
// - "house":   our own promo slide (no account needed, always works)
// - "smartlink": a promo slide that taps out to AD_SMARTLINK_URL
//   (CrakRevenue / LosPollos style dating smartlink)
// - "network": the zone code of an ad network (ExoClick, JuicyAds,
//   TrafficStars…) pasted into AD_NETWORK_SNIPPET
//
// Fallbacks: if the chosen mode has no code/link filled in yet, the
// slot shows the house promo instead of a blank slide.
// ---------------------------------------------------------------------------

export const AD_ENABLED = true;

/** Insert one ad slide after every N reels. */
export const AD_EVERY_N = 8;

export const AD_MODE: "house" | "smartlink" | "network" = "network";

/** Dating smartlink (mode "smartlink"). Paste your link here. */
export const AD_SMARTLINK_URL = "";

/**
 * Ad-network zone code (mode "network"). Paste the network's full
 * snippet exactly as given (script tags and all) — it is injected
 * into the ad slide when the slide becomes visible.
 * Current: ExoClick "Xreels Feed" Recommendation Widget, zone 6121524
 * (created 2026-12-05).
 */
export const AD_NETWORK_SNIPPET = `<script async type="application/javascript" src="https://a.magsrv.com/ad-provider.js"></script>
<ins class="eas6a97888e20" data-zoneid="6121524"></ins>
<script>(AdProvider = window.AdProvider || []).push({"serve": {}});</script>`;

// House / smartlink promo slide content.
export const PROMO_HEADLINE = "Enjoying the reels?";
export const PROMO_TEXT =
  "Join our Telegram channel for fresh reels every day.";
export const PROMO_BUTTON = "Join on Telegram";
/** Where the house promo button goes. Empty = the button shares the site instead. */
export const HOUSE_AD_URL = "";
