// ---------------------------------------------------------------------------
// Minimal VAST 4.x client — no dependencies.
//
// Fetches a publisher VAST tag, follows Wrapper ads (VASTAdTagURI) up to
// MAX_WRAPPER_DEPTH hops, picks the best MediaFile for a 9:16 vertical
// feed, and exposes the impression / tracking / click URLs so the player
// can fire the standard VAST events: impression, creativeView, start,
// firstQuartile, midpoint, thirdQuartile, complete, skip, click.
//
// Nothing here assumes a network: any URL that returns a real VAST
// document works (ExoClick VAST, HilltopAds VAST, …). A plain script
// tag or an HTML page is NOT a VAST tag and will fail validation.
// ---------------------------------------------------------------------------

export interface VastMediaFile {
  src: string;
  type: string;
  width: number;
  height: number;
  bitrate: number;
  delivery: string;
}

export interface VastAd {
  /** AdSystem value, when present (e.g. the network's name). */
  system: string;
  /** Impression tracking URLs (fire once, when the ad starts). */
  impressions: string[];
  /** event name -> tracking URLs. */
  tracking: Record<string, string[]>;
  /** Where a click on the ad lands. */
  clickThrough: string;
  /** Extra click trackers (fire alongside the clickThrough). */
  clickTracking: string[];
  /** Linear creative duration in seconds (0 when unknown). */
  durationSec: number;
  /** MediaFiles from the chosen linear creative. */
  mediaFiles: VastMediaFile[];
  /** The selected best file for a vertical feed. */
  media: VastMediaFile;
  /** skipoffset in seconds when the creative declares one, else null. */
  skipAfterSec: number | null;
}

const MAX_WRAPPER_DEPTH = 5;

/** Expand the common macros a publisher may leave in a VAST tag URL. */
export function expandMacros(url: string): string {
  const page = typeof window !== "undefined" ? window.location.href : "";
  const cb = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
  return url
    .replaceAll("__PAGE_URL__", encodeURIComponent(page))
    .replaceAll("[PAGE_URL]", encodeURIComponent(page))
    .replaceAll("__CACHEBUSTER__", cb)
    .replaceAll("%%CACHEBUSTER%%", cb)
    .replaceAll("[CACHEBUSTER]", cb)
    .replaceAll("__TIMESTAMP__", String(Date.now()))
    .replaceAll("[TIMESTAMP]", String(Date.now()));
}

/** Fire tracking URLs without blocking playback. */
export function ping(urls: string[]): void {
  for (const raw of urls) {
    if (!raw) continue;
    const url = expandMacros(raw);
    try {
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        if (navigator.sendBeacon(url)) continue;
      }
      void fetch(url, { mode: "no-cors", keepalive: true }).catch(() => {});
    } catch {
      // Tracking must never break playback.
    }
  }
}

function texts(el: Element, tag: string): string[] {
  return Array.from(el.getElementsByTagName(tag))
    .map((n) => (n.textContent || "").trim())
    .filter(Boolean);
}

function parseDuration(raw: string): number {
  // VAST durations are HH:MM:SS or HH:MM:SS.mmm
  const m = raw.trim().match(/^(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/);
  if (!m) return 0;
  return (
    Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4] || 0) / 1000
  );
}

function parseSkipOffset(raw: string, durationSec: number): number | null {
  const v = raw.trim();
  if (!v) return null;
  if (v.endsWith("%")) {
    const pct = Number(v.slice(0, -1));
    return Number.isFinite(pct) && durationSec > 0
      ? (pct / 100) * durationSec
      : null;
  }
  const sec = parseDuration(v);
  return sec > 0 ? sec : null;
}

function pickMedia(files: VastMediaFile[]): VastMediaFile | null {
  const playable = files.filter(
    (f) =>
      f.src &&
      (f.type === "video/mp4" || f.type === "" || f.delivery === "progressive"),
  );
  if (playable.length === 0) return null;
  const score = (f: VastMediaFile): number => {
    const ratio = f.width > 0 && f.height > 0 ? f.width / f.height : 16 / 9;
    // Prefer portrait close to 9:16, then a sane resolution, then bitrate.
    const portraitFit = -Math.abs(ratio - 9 / 16) * 1000;
    const sizeFit = -Math.abs(f.height - 1280) / 10;
    const bitrateFit = Math.min(f.bitrate, 4000) / 100;
    const mp4Bonus = f.type === "video/mp4" ? 50 : 0;
    return portraitFit + sizeFit + bitrateFit + mp4Bonus;
  };
  return [...playable].sort((a, b) => score(b) - score(a))[0];
}

function parseInLine(adEl: Element): VastAd | null {
  const inLine = adEl.getElementsByTagName("InLine")[0];
  if (!inLine) return null;
  const impressions = texts(inLine, "Impression");
  const system = texts(inLine, "AdSystem")[0] || "";

  const tracking: Record<string, string[]> = {};
  let clickThrough = "";
  let clickTracking: string[] = [];
  let durationSec = 0;
  let skipAfterSec: number | null = null;
  let mediaFiles: VastMediaFile[] = [];

  for (const creative of Array.from(inLine.getElementsByTagName("Creative"))) {
    const linear = creative.getElementsByTagName("Linear")[0];
    if (!linear) continue;
    durationSec = parseDuration(texts(linear, "Duration")[0] || "");
    const skipAttr = linear.getAttribute("skipoffset");
    if (skipAttr) skipAfterSec = parseSkipOffset(skipAttr, durationSec);

    for (const ev of Array.from(linear.getElementsByTagName("Tracking"))) {
      const name = ev.getAttribute("event");
      const url = (ev.textContent || "").trim();
      if (name && url) (tracking[name] ||= []).push(url);
    }
    const videoClicks = linear.getElementsByTagName("VideoClicks")[0];
    if (videoClicks) {
      clickThrough = texts(videoClicks, "ClickThrough")[0] || "";
      clickTracking = texts(videoClicks, "ClickTracking");
    }
    for (const mf of Array.from(linear.getElementsByTagName("MediaFile"))) {
      mediaFiles.push({
        src: (mf.textContent || "").trim(),
        type: mf.getAttribute("type") || "",
        width: Number(mf.getAttribute("width") || 0),
        height: Number(mf.getAttribute("height") || 0),
        bitrate: Number(mf.getAttribute("bitrate") || 0),
        delivery: mf.getAttribute("delivery") || "",
      });
    }
    break; // first linear creative is the video ad
  }

  const media = pickMedia(mediaFiles);
  if (!media) return null;
  return {
    system,
    impressions,
    tracking,
    clickThrough,
    clickTracking,
    durationSec,
    mediaFiles,
    media,
    skipAfterSec,
  };
}

async function fetchVastXml(url: string, timeoutMs: number): Promise<Document> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(expandMacros(url), {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`VAST HTTP ${res.status}`);
    const text = await res.text();
    const doc = new DOMParser().parseFromString(text, "text/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) {
      throw new Error("VAST response is not valid XML");
    }
    if (doc.getElementsByTagName("VAST").length === 0) {
      throw new Error("Response is not a VAST document");
    }
    return doc;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveDoc(
  doc: Document,
  timeoutMs: number,
  depth: number,
): Promise<VastAd | null> {
  // Top-level <Error> with no <Ad> = the network has nothing to show.
  const ads = Array.from(doc.getElementsByTagName("Ad"));
  if (ads.length === 0) return null;
  for (const adEl of ads) {
    const wrapper = adEl.getElementsByTagName("Wrapper")[0];
    if (wrapper) {
      const uri = texts(wrapper, "VASTAdTagURI")[0];
      if (!uri || depth >= MAX_WRAPPER_DEPTH) continue;
      try {
        const next = await fetchVastXml(uri, timeoutMs);
        const resolved = await resolveDoc(next, timeoutMs, depth + 1);
        if (resolved) {
          // Wrapper impressions/trackers fire together with the in-line ad's.
          const wrapImpressions = texts(wrapper, "Impression");
          const merged: Record<string, string[]> = { ...resolved.tracking };
          for (const ev of Array.from(wrapper.getElementsByTagName("Tracking"))) {
            const name = ev.getAttribute("event");
            const url = (ev.textContent || "").trim();
            if (name && url) (merged[name] ||= []).push(url);
          }
          return {
            ...resolved,
            impressions: [...wrapImpressions, ...resolved.impressions],
            tracking: merged,
          };
        }
      } catch {
        // Try the next <Ad> in the document.
      }
      continue;
    }
    const inLine = parseInLine(adEl);
    if (inLine) return inLine;
  }
  return null;
}

/**
 * Request one ad from a VAST tag URL.
 * Returns null for a legitimate no-fill (empty VAST); throws on
 * transport/parse errors so the caller can count and fall back.
 */
export async function requestVastAd(
  vastUrl: string,
  timeoutMs: number,
): Promise<VastAd | null> {
  const doc = await fetchVastXml(vastUrl, timeoutMs);
  return resolveDoc(doc, timeoutMs, 0);
}
