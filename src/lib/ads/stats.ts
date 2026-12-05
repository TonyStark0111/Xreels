// ---------------------------------------------------------------------------
// Ad statistics, kept in this browser's localStorage and shown on the
// /admin dashboard. These are the events this device actually saw:
// requests, fills, impressions, starts, quartiles, completions, clicks.
//
// REVENUE IS NOT TRACKED HERE. A VAST tag carries no revenue data, so
// earnings can only come from the networks' own publisher panels
// (ExoClick / HilltopAds statistics). The dashboard says so instead of
// inventing numbers.
// ---------------------------------------------------------------------------

import type { AdNetworkId } from "./config";

export interface NetworkStats {
  requests: number;
  fills: number;
  impressions: number;
  starts: number;
  firstQuartile: number;
  midpoint: number;
  thirdQuartile: number;
  completes: number;
  clicks: number;
  errors: number;
}

export type AllStats = Record<AdNetworkId, NetworkStats>;

const STORAGE_KEY = "xreels_ad_stats_v1";

function emptyStats(): NetworkStats {
  return {
    requests: 0,
    fills: 0,
    impressions: 0,
    starts: 0,
    firstQuartile: 0,
    midpoint: 0,
    thirdQuartile: 0,
    completes: 0,
    clicks: 0,
    errors: 0,
  };
}

export function emptyAllStats(): AllStats {
  return { exoclick: emptyStats(), hilltopads: emptyStats() };
}

export function readStats(): AllStats {
  if (typeof window === "undefined") return emptyAllStats();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyAllStats();
    const parsed = JSON.parse(raw) as Partial<AllStats>;
    const out = emptyAllStats();
    for (const id of ["exoclick", "hilltopads"] as const) {
      const s = parsed[id];
      if (!s) continue;
      for (const k of Object.keys(out[id]) as (keyof NetworkStats)[]) {
        if (typeof s[k] === "number" && Number.isFinite(s[k])) out[id][k] = s[k];
      }
    }
    return out;
  } catch {
    return emptyAllStats();
  }
}

function writeStats(stats: AllStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {}
}

export function recordStat(
  network: AdNetworkId,
  key: keyof NetworkStats,
  by = 1,
): void {
  if (typeof window === "undefined") return;
  const stats = readStats();
  stats[network][key] += by;
  writeStats(stats);
}

export function resetStats(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

/** Fill rate as a percentage: filled responses / requests. */
export function fillRate(stats: NetworkStats): number {
  if (stats.requests === 0) return 0;
  return Math.round((stats.fills / stats.requests) * 1000) / 10;
}
