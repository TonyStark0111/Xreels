# Xreels on Cloudflare Pages — Tutorial

How this site is deployed to Cloudflare Pages, how to redeploy it, and
how to fix the problems that actually happened. Keep this file with the
repo — anyone (including future you) can redo the whole setup from here.

**Live addresses**

| Copy | URL | Host |
| --- | --- | --- |
| Main | https://xreels-wujx.netlify.app | Netlify |
| Cloudflare | https://xreels-bd3.pages.dev | Cloudflare Pages |

Both copies deploy from the same GitHub repo: **TonyStark0111/Xreels**,
branch **main**. One `git push` redeploys **both**.

---

## 1. How it works (read this first)

Cloudflare Pages cannot run a normal Next.js server. The repo is
prepared so the same code builds two ways:

- **Netlify** builds with `npm run build` (normal Next.js).
- **Cloudflare Pages** builds with `npm run pages:build`, which runs
  `@cloudflare/next-on-pages` and turns every page/API route into an
  edge Worker in `.vercel/output/static`.

Three things in the code make that possible — do not remove them:

1. **Every dynamic route/page exports `export const runtime = "edge"`**
   (home, /gifreels, /shorts, /pinporn, /creator/[name], and all
   /api/* routes). The Cloudflare build fails without it.
2. **Server-side fetches use `next: { revalidate: 0 }`, never
   `cache: "no-store"`.** Workers' `fetch` *throws* on the `cache`
   option ("The 'cache' field on 'RequestInitializerDict' is not
   implemented"). Browser-side fetches (pinporn.ts, vast.ts) may keep
   `cache: "no-store"` — browsers accept it.
3. **Pinned build tools in `package.json` devDependencies:**
   - `@cloudflare/next-on-pages` **1.12.1** — the newer 1.13.x demands
     Next ≥ 14.3; this app is Next 14.2.
   - `vercel` **35.2.1** — next-on-pages shells out to `vercel build`.
     A newer Vercel CLI (e.g. v68) produces output the adapter cannot
     bundle (build dies with `Could not resolve "async_hooks"`).
   Do not "update" these two casually; update them together, locally,
   and only after `npm run pages:build` passes.

`wrangler.toml` in the repo root carries the Pages settings:
project name, `compatibility_date = "2024-11-01"`,
`compatibility_flags = ["nodejs_compat"]`, and
`pages_build_output_dir = ".vercel/output/static"`.

---

## 2. First-time setup (already done — for reference / redo)

1. Cloudflare dashboard → **Workers & Pages → Create → Pages →
   Connect to Git** → choose **TonyStark0111/Xreels**, branch `main`.
2. Build settings:
   - **Build command:** `npm run pages:build`
   - **Build output directory:** `.vercel/output/static`
   - **Root directory:** *(leave empty)*
3. Environment variable (Settings → Environment variables, or during
   setup): `NODE_VERSION` = `20`.
4. **Required:** Settings → Functions → Compatibility Flags — add
   **`nodejs_compat`** for **Production AND Preview**, and set the
   Compatibility Date to **2024-11-01 or later** for both.
   Without this flag the deployed site shows Cloudflare's
   "no nodejs_compat" error page instead of the app.
5. Save and deploy. First build takes a few minutes. The address is
   `https://<project>.pages.dev` (this project got `xreels-bd3`
   because the plain name was taken).

---

## 3. Redeploying

- **Automatic:** push to `main` on GitHub → Netlify and Cloudflare
  Pages both rebuild and redeploy. Wait ~2–5 minutes, then hard-refresh.
- **Manual:** Cloudflare dashboard → the Pages project → Deployments →
  **Retry deployment** (or "Create deployment" to rebuild the same
  commit).

---

## 4. The mirror fallback (why Home/Shorts work on Pages at all)

Some sources refuse to talk to Cloudflare's shared outgoing IPs:

- **RedGIFs** answers **HTTP 429** (rate limit) to every API call
  from a Pages worker → Home and Creator feeds fail.
- **xHamster** serves Pages a bot-check page → Shorts come back empty.
- GifReels does not block Cloudflare, so it works directly.

Fix built into the code (`src/lib/mirror.ts`): when an API route's
direct fetch **fails or returns an empty page**, the route asks the
**Netlify copy** for the same feed JSON
(`https://xreels-wujx.netlify.app/api/...`) and returns that instead.
A special header (`x-xreels-mirror`) stops the two copies from calling
each other in a loop.

Consequences:

- **The Netlify copy must stay alive.** If Netlify goes down, the
  Pages copy loses Home, Shorts and Creator data (GifReels still works).
- To point the mirror somewhere else, set the env var
  `XREELS_MIRROR_BASE` on the Pages project (e.g. a future custom
  domain). No code change needed.

---

## 5. Ads on the Pages copy

HilltopAds zones are registered **per domain**. The working VAST zone
is registered to the **Netlify** domain, so **ads do not fill on
xreels-bd3.pages.dev yet** — the reels play, the ad slides just find
no fill from that domain.

To enable ads on the Pages copy: add `xreels-bd3.pages.dev` as a new
site in HilltopAds → verify ownership (they issue a *different*
verification token for the new site — the meta tag in the code belongs
to the Netlify site) → create a VAST zone for it → put that zone's tag
URL in the Pages project's env vars or ask for a code change so each
deployment uses its own tag.

---

## 6. Local development

```bash
npm run dev          # normal Next.js dev server (Node)
npm run build        # the Netlify build — must always pass
npm run pages:build  # the Cloudflare build — must pass before pushing
npm run pages:dev    # serve the Cloudflare build locally with wrangler
```

Always run **both** builds before pushing changes that touch routes,
libs or dependencies: a change can pass `next build` and still break
the edge build (that is exactly how the `cache: "no-store"` bug
happened).

Note: `pages:dev` runs in a sandbox whose outgoing traffic may be
proxied; upstream fetches can fail there with TLS errors
(`WRONG_VERSION_NUMBER`) even though the same build works on real
Cloudflare, where fetches go direct. Judge API health on the live
pages.dev address, not only on the local worker.

---

## 7. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Pages build fails: "routes were not configured to run with the Edge Runtime" | A new route/page is missing the edge export | Add `export const runtime = "edge";` to that file |
| Pages build fails: `Could not resolve "async_hooks"` | Wrong `vercel` CLI version got installed | Keep `vercel` pinned at 35.2.1 in devDependencies; delete `node_modules` + `package-lock.json` regeneration is **not** needed — `npm i` with the pins is enough |
| Deployed site shows a Cloudflare "nodejs_compat" error page | Compatibility flag missing | §2 step 4 — add `nodejs_compat` for Production **and** Preview, date ≥ 2024-11-01, then redeploy |
| Home feed: "Couldn't load the feed" on Pages, fine on Netlify | RedGIFs 429 from Cloudflare IPs and the mirror is unreachable | Check the Netlify copy is up (`curl https://xreels-wujx.netlify.app/api/feed?page=1`); the mirror depends on it |
| Shorts page empty on Pages, fine on Netlify | xHamster bot-block + mirror unreachable | Same as above, with `/api/shorts?page=1` |
| Everything empty on Pages right after a push | Deploy still rolling out (different Cloudflare locations update minutes apart) | Wait 5 minutes and retest before changing anything |
| Ads never appear on the Pages copy | HilltopAds zone is bound to the Netlify domain | See §5 |

---

## 8. Quick health check

```bash
curl https://xreels-bd3.pages.dev/api/feed?page=1      # RedGIFs (via mirror)
curl https://xreels-bd3.pages.dev/api/shorts?page=1    # xHamster (via mirror)
curl https://xreels-bd3.pages.dev/api/gifreels?page=1  # GifReels (direct)
curl "https://xreels-bd3.pages.dev/api/creator?name=marlevelling"
```

Every command should return JSON starting with `{"items":[{...` —
an `error` field or `"items":[]` means that source is down (see §7).
