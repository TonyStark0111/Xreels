# XReel Clone — adult vertical reels PWA

A TikTok/Reels-style adult video site in the pattern of xreel.app:
full-screen 18+ age gate, then a vertical snap-scroll reel feed with
autoplay, plus Desi reels, search, creator pages and a Blue Films
section. **It hosts nothing** — every video plays from its source.

On-site brand is the wordmark **xreels**, set in one place:
`src/lib/site.ts` → `SITE_NAME` (titles and the PWA manifest name in
`public/manifest.webmanifest` should be updated to match if renamed).

## Sources (all verified live, 2026-12-03)

| Section | Source | How it works |
| --- | --- | --- |
| Home feed, Desi, Search, Creators | **RedGIFs** public API | Server-side token from `api.redgifs.com/v2/auth/temporary` (no key/signup). The token is bound to the User-Agent **and IP** that requested it, so one fixed UA is used everywhere, the token is cached ~20h, and a 401 (`WrongSender`) triggers a fresh token + retry (up to 5 attempts — needed on hosts whose egress IP rotates). Search uses the `tags` parameter with `type=g` — the legacy `search_text` parameter is ignored by RedGIFs today (verified: it returns the global feed for any query). Videos play direct from `media.redgifs.com`. |
| Blue Films | **XDesiX** (xdesix.com, KVS) | Listing pages scraped server-side (`/new/`, `/new/<page>/` — 107 pages). Cards show the KVS thumbnail + duration; the watch page plays the official embed `https://xdesix.com/embed/<id>` in a sandboxed iframe, with a link out to XDesiX as fallback. Note: from some networks the embed player answers "You are not allowed to watch this video" (upstream network restriction, same class as other KVS embeds) — it works in normal browsers where XDesiX allows embeds. |
| Desi MMS / Viral MMS / Live (on the original) | — | **Not included.** The original's DesiHub1 / viralmms.net direct-MP4 feeds have no verified public API, so instead the **Desi** pill is a RedGIFs feed filtered by the `desi` tag — real, working Desi reels through the verified API. Live (Stripchat affiliate) was skipped: its API is not verified. |

## Pages

- `/` — home reel feed (RedGIFs trending), infinite scroll
- `/desi` — Desi Reels (RedGIFs `desi` tag feed)
- `/search` — search box + popular-tag chips + top RedGIFs niches;
  `/search?q=<tag>` shows results as a reel feed. Tapping a tag on a
  reel also lands here.
- `/creator/<userName>` — that creator's reels (RedGIFs user feed)
- `/blue-films` — XDesiX film grid with Prev/Next pagination
- `/blue-films/<id>` — watch page with the XDesiX embed player

Reel behaviour: one video fills the screen, snap-scroll, only the
active reel plays (others pause), muted autoplay, tap the video to
pause/play, global mute/unmute button, share button (Web Share API →
clipboard fallback with "Link copied" toast), creator chip with
avatar. Age gate is a single "Yes, I am 18+" button, remembered in
`localStorage` (`xreel_age_ok`). No login, no database, no env vars.

## API routes (server-side, short in-memory cache)

- `GET /api/feed?q=&order=trending|latest|best&page=`
- `GET /api/creator?name=&page=`
- `GET /api/niches`
- `GET /api/blue-films?page=`
- `GET /api/blue-films/<id>`

## Run locally

```bash
npm install
npm run build
npm start        # http://localhost:3000
```

## Deploy to Netlify

1. Import this project (repo or folder) into Netlify.
2. Build command: `npm run build`, publish: `.next` — already set in
   `netlify.toml` (Node 20).
3. **No environment variables needed.** Deploy.

## Stack

Next.js 14 (App Router, TypeScript), plain CSS, Node 20. Same shape
as FreepClone: no database, no accounts, sources are scraped/API-fed
at request time with a short in-memory cache.
