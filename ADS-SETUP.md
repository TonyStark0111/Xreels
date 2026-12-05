# Xreels — VAST advertising setup

The feed inserts one sponsored slide after every **6 organic reels**
(configurable). Ads are real VAST video ads, played natively in the
feed (9:16 vertical preferred, muted autoplay, swipe to skip at any
time). Two networks are supported:

- **ExoClick** — primary
- **HilltopAds** — fallback, tried once when the primary returns
  no-fill or errors

No publisher IDs, zone IDs or VAST URLs are built into the code.
You create your own publisher accounts and supply your own VAST tag
URLs. Nothing works (and no ad slides appear) until at least one
network has a VAST URL.

## 1. Get your VAST tag URLs

- **ExoClick:** in the publisher panel create a **Video** zone that
  issues a **VAST tag URL** (In-Stream / Vertical Video). Copy the
  full VAST URL — it is a URL that returns XML, *not* a `<script>`
  snippet and *not* the native-widget code.
- **HilltopAds:** in the publisher panel create a **VAST video** tag
  and copy its URL the same way.

A normal advertising script is not a VAST tag and will fail the
dashboard's VAST test.

## 2. Configure the site (choose ONE method)

### A. Site-wide, for every visitor (recommended)

Set environment variables on the host (Netlify → Site settings →
Environment variables), then redeploy:

- `NEXT_PUBLIC_EXOCLICK_VAST_URL` — your ExoClick VAST tag URL
- `NEXT_PUBLIC_HILLTOPADS_VAST_URL` — your HilltopAds VAST tag URL

Or paste the URLs into the defaults in `src/lib/ads/config.ts`
(`DEFAULT_EXOCLICK_VAST_URL` / `DEFAULT_HILLTOPADS_VAST_URL`) and
redeploy.

### B. Per-browser, from the admin dashboard

Open **`/admin`** on the site:

- Enable/disable the whole system, each network, and which network
  is primary
- Paste each network's VAST tag URL and press **Test VAST response**
- Set ad frequency and the per-network request timeout
- Set the content category (Adult / 18+ or Mainstream)
- View this browser's statistics: requests, fills, fill rate,
  impressions, starts, 25/50/75% quartiles, completions, clicks,
  errors

Dashboard settings are stored only in that browser's localStorage
(this site has no database) — use method A for settings that must
apply to every visitor. No account passwords are asked for or stored
anywhere.

## 3. How it behaves

- One request per network per ad slide (primary first, fallback
  once) — no duplicate requests or impressions.
- VAST wrappers are followed up to 5 hops; impression, creativeView,
  start, quartile, complete, skip and click events are tracked.
- The ad video plays only while its slide is on screen; swiping away
  pauses it and fires the skip event when the creative provides one.
- If both networks return no-fill, the slide shows a short
  "No ad right now" note and the user swipes on — the feed never
  blocks on ads.
- Ads never count as organic reels, and infinite scrolling and all
  content sources (Home, xHamster, PinPorn, GifReels, creators) are
  unchanged.

## 4. Revenue

A VAST tag carries no revenue data, so the dashboard deliberately
shows no earnings. Check revenue in your ExoClick and HilltopAds
publisher panels.

## 5. Adult content

The site is 18+ behind the existing age gate, which is unchanged.
Use the Adult content category and only VAST tags issued for adult
inventory, per each network's adult-content advertising policies.
