# XReels — adult vertical reels PWA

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
| PinPorn | **PinPorn** (pin.porn) snapshot catalogue | PinPorn's API is open from residential connections but returns **403 to datacenter egress** (verified from Netlify, and public proxies are blocked the same way), so the feed cannot be fetched live from this host. Instead the catalogue was crawled once via its per-video API (`/api/video/?video_id=N`) into `src/data/pinporn.json` (~12k portrait shorts with real titles, creators, tags) and the feed samples it randomly — the same repo-files approach the desi-xxx-shorts project uses. Files are `pin.porn/get_file/<hash>/…mp4` links that 302 to the storage host and play in visitors' browsers openly (206, no referer needed); single rendition (~614×1080), posters are the deterministic 180×320 KVS screenshot URLs, no duration published. The creator chip links out to the author's pin.porn user page. Refresh = re-run the crawl, replace the JSON. |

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
- `/pinporn` — PinPorn feed (portrait shorts, randomised upstream on every fetch), infinite scroll; the creator chip links out to the author's PinPorn profile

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
- `GET /api/pinporn?page=`

## Run locally

```bash
npm install
npm run build
npm start
```

## Deploy (Netlify)

Connect this repo and deploy: build command `npm run build`
(already in `netlify.toml`), Node 20, **no environment variables**.
