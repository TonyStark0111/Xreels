# XReelss — adults vertical reels PWA

A TikTok/Reels-style adult video site in the pattern of xreel.app:
full-screen 18+ age gate, then a vertical snap-scroll reel feed with
autoplay and creator pages. **It hosts nothing** — every video plays
from its source.

On-site brand is the wordmark **xreels**, set in one place:
`src/lib/site.ts` → `SITE_NAME` (titles and the PWA manifest name in
`public/manifest.webmanifest` should be updated to match if renamed).

## Source (verified live, 2026-12-03)

| Section | Source | How it works |
| --- | --- | --- |
| Home feed, Creators | **RedGIFs** public API | Server-side token from `api.redgifs.com/v2/auth/temporary` (no key/signup). The token is bound to the User-Agent **and IP** that requested it, so one fixed UA is used everywhere, the token is cached ~20h, and a 401 (`WrongSender`) triggers a fresh token + retry (up to 5 attempts — needed on hosts whose egress IP rotates). Filtering uses the `tags` parameter with `type=g` — the legacy `search_text` parameter is ignored by RedGIFs today. Videos play direct from `media.redgifs.com`. |
| xHamster Shorts | **xHamster** (scraped, no API) | Category shorts pages (`/categories/<cat>/shorts`, ~46 links each, `?page=N`) are server-rendered; each shorts page embeds a `window.initials` JSON whose `layoutPage.momentProps` carries direct MP4 renditions on `xhcdn.com` (signed, ~24h), poster, duration and author. Portrait only — orientation comes from the poster's `s(w:…,h:…)` params (the HLS ladder string is misleading: the 240p file of a portrait moment is really 240x426). Feed rotates categories per page; built pages are cached 30 min, details 6h. Videos play direct from xhcdn (one 302 hop, then 206). |
| GifReels | **GifReels** (gifreels.com, scraped) | Despite the name, its "GIF" posts are real MP4 videos with sound. Listing pages (`/`, `/new`, `/explore`, `?page=N`, 12 posts each, deep pagination) render a grid carrying each post's uid, poster, real width/height and title, and the page's Astro island payload adds views, createdAt, author and tags. Media URLs are deterministic — `p5rn.com/cdn/storage/production/gifreels/post/<uid>/gif.mp4` (poster `…/poster-240.webp`) — and play openly (206, no referer); files are small (~0.7 MB sample), single rendition. Feed rotates the three sections per page; built pages are cached 30 min. The creator chip links to the post on gifreels.com. |
| PinPorn | **PinPorn** (pin.porn) live API via relay Worker | Live aggregator: the visitor's browser fetches `pin.porn/api/videoInfo/` (randomised batches from a ~230k-video catalogue, real titles/creators/tags) **through a tiny Cloudflare Worker relay** — pin.porn returns 403 to datacenter egress (Netlify included) and sends no CORS headers, but Workers egress passes its bot check (verified). The relay is allowlisted to `pin.porn/api/` URLs only and its address is the `PINPORN_RELAY` constant in `src/lib/pinporn.ts`; only the small JSON crosses the Worker (free tier is plenty), while files are `pin.porn/get_file/<hash>/…mp4` links that 302 to the storage host and play in the browser openly (206, no referer needed); single rendition (~614×1080), posters 180×320, no duration published. The creator chip links out to the author's pin.porn user page. Relay setup: create a Worker, paste the relay code (allowlist fetch + CORS headers), deploy, set `PINPORN_RELAY` to its `*.workers.dev` address. |

Media note: RedGIFs' CDN returns **403** for any video/poster/avatar
requested with this site as `Referer` (hotlink protection). The app
therefore sends **no referrer** at all — a document-wide
`<meta name="referrer" content="no-referrer">` (Next metadata
`referrer` field) plus `referrerPolicy="no-referrer"` on avatar
images. Without that, reels render black.

## Pages

- `/` — home reel feed (RedGIFs trending), infinite scroll
- `/creator/<userName>` — that creator's reels (RedGIFs user feed)
- `/shorts` — xHamster Shorts feed (portrait moments), infinite scroll; the creator chip links out to the author's xHamster profile
- `/pinporn` — PinPorn feed (portrait shorts, live from pin.porn's API via the relay Worker), infinite scroll; the creator chip links out to the author's PinPorn profile
- `/gifreels` — GifReels feed (short MP4 clips with sound), infinite scroll; the creator chip links out to the post on gifreels.com

Reel behaviour: one video fills the screen, snap-scroll, only the
active reel plays (others pause), muted autoplay, tap the video to
pause/play, global mute/unmute button, share button (Web Share API →
clipboard fallback with "Link copied" toast), creator chip with
avatar, and visible **Quality pills** (Auto / HD / SD · Data saver)
under the Home pill — SD plays RedGIFs' `-mobile` file, roughly 4x
smaller than HD; the choice is remembered and switching keeps the
playback position. Age gate is a single "Yes, I am 18+" button,
remembered in `localStorage` (`xreel_age_ok`). No login, no database,
no env vars.

## API routes (server-side, short in-memory cache)

- `GET /api/feed?q=&order=trending|latest|best&page=`
- `GET /api/creator?name=&page=`
- `GET /api/shorts?page=`
- `GET /api/gifreels?page=`

## In-feed ads

The feed inserts an ad slide after every N reels (the xreel.app
pattern), configured in `src/lib/ads.ts`: `AD_EVERY_N` (default 8),
`AD_MODE` — `house` (own promo slide; the button shares the site,
or opens `HOUSE_AD_URL` when set), `smartlink` (promo slide that
taps out to `AD_SMARTLINK_URL`), or `network` (the zone snippet of
an ad network — ExoClick, JuicyAds, TrafficStars — pasted verbatim
into `AD_NETWORK_SNIPPET` and injected when the slide becomes
visible). If the chosen mode has no link/code yet, the slot falls
back to the house promo instead of showing a blank slide.
- PinPorn has no server route — the browser calls the relay Worker directly (see the source table).

## Run locally

```bash
npm install
npm run build
npm start
```

## Deploy (Netlify)

Connect this repo and deploy: build command `npm run build`
(already in `netlify.toml`), Node 20, **no environment variables**.
