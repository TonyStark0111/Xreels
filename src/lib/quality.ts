// Video quality choice for reels.
// RedGIFs serves two files per reel: the HD original (often 4-8 MB for a
// short clip) and a "-mobile" SD version (roughly 4x smaller). The user
// picks with visible pills in the top bar; the choice is remembered and
// shared with the feed through a window event (same-tab) + localStorage.

export type Quality = "auto" | "hd" | "sd";
export type ResolvedQuality = "hd" | "sd";

export const QUALITY_KEY = "xreels_quality";
export const QUALITY_EVENT = "xreels-quality";

export function readQuality(): Quality {
  try {
    const v = window.localStorage.getItem(QUALITY_KEY);
    if (v === "hd" || v === "sd" || v === "auto") return v;
  } catch {}
  return "auto";
}

export function saveQuality(q: Quality) {
  try {
    window.localStorage.setItem(QUALITY_KEY, q);
  } catch {}
  window.dispatchEvent(new CustomEvent<Quality>(QUALITY_EVENT, { detail: q }));
}

/** Auto = SD on slow / data-saver connections, HD otherwise. */
export function resolveQuality(q: Quality): ResolvedQuality {
  if (q === "hd") return "hd";
  if (q === "sd") return "sd";
  try {
    const conn = (
      navigator as Navigator & {
        connection?: { effectiveType?: string; saveData?: boolean };
      }
    ).connection;
    if (conn?.saveData) return "sd";
    const t = conn?.effectiveType || "";
    if (t === "slow-2g" || t === "2g" || t === "3g") return "sd";
  } catch {}
  return "hd";
}
