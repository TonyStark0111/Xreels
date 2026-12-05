// ---------------------------------------------------------------------------
// Xreels advertising configuration — ExoClick (primary) + HilltopAds
// (fallback), both served as VAST video tags.
//
// NO publisher IDs, zone IDs or VAST URLs are built into this file.
// The user creates their own publisher accounts and supplies their own
// VAST tag URLs — either site-wide (the DEFAULTS below, or the
// NEXT_PUBLIC_* environment variables on the host) or per-device from
// the /admin dashboard (stored in that browser's localStorage only).
//
// Resolution order for every field:
//   1. /admin dashboard override (localStorage, this browser only)
//   2. NEXT_PUBLIC_* environment variable (site-wide, set on Netlify)
//   3. The DEFAULT_* constants below (site-wide, edited in code)
// ---------------------------------------------------------------------------

export type AdNetworkId = "exoclick" | "hilltopads";

export interface NetworkConfig {
  enabled: boolean;
  /** The publisher's own VAST tag URL. Empty = this network is unused. */
  vastUrl: string;
}

export interface AdsConfig {
  /** Master switch for the whole ad system. */
  enabled: boolean;
  /** Which network is tried first; the other one is the fallback. */
  primary: AdNetworkId;
  exoclick: NetworkConfig;
  hilltopads: NetworkConfig;
  /** Insert one ad slide after every N organic reels. */
  frequency: number;
  /** Max time to wait for one network's VAST response, in ms. */
  requestTimeoutMs: number;
  /** Seconds the feed swipe stays locked once an ad starts playing. 0 = off. */
  lockSeconds: number;
  /** Content category the inventory is requested for. */
  contentCategory: "adult" | "mainstream";
}

// Site-wide defaults. Paste your VAST tag URLs here (or set the
// NEXT_PUBLIC_ env vars on the host) to enable ads for every visitor.
const DEFAULT_EXOCLICK_VAST_URL =
  process.env.NEXT_PUBLIC_EXOCLICK_VAST_URL || "";
const DEFAULT_HILLTOPADS_VAST_URL =
  process.env.NEXT_PUBLIC_HILLTOPADS_VAST_URL ||
  // "Xreels VAST" zone 7694369 (HilltopAds account 407371, site 934456),
  // issued by the panel 2026-12-05 and verified to return VAST 3.0 with
  // portrait 404x720 MP4 creatives.
  "https://amusedstudent.com/dfmEFmz.dkGQNhvrZqGbUV/weYmm9DuXZ/UnlBkWPuTRcM2TOkTOQXzsN/jukctSNDzHY/5MNtD1M/3-Mywx";

export const DEFAULT_ADS_CONFIG: AdsConfig = {
  enabled: true,
  primary: "exoclick",
  exoclick: { enabled: true, vastUrl: DEFAULT_EXOCLICK_VAST_URL },
  hilltopads: { enabled: true, vastUrl: DEFAULT_HILLTOPADS_VAST_URL },
  frequency: 6,
  requestTimeoutMs: 4000,
  lockSeconds: 5,
  contentCategory: "adult",
};

const STORAGE_KEY = "xreels_ads_config_v1";

/** Networks in waterfall order for a config: primary first, then the other. */
export function waterfallOrder(
  cfg: AdsConfig,
): { id: AdNetworkId; config: NetworkConfig }[] {
  const other: AdNetworkId = cfg.primary === "exoclick" ? "hilltopads" : "exoclick";
  return [
    { id: cfg.primary, config: cfg[cfg.primary] },
    { id: other, config: cfg[other] },
  ];
}

/** True when at least one network is enabled AND has a VAST URL. */
export function adsAreConfigured(cfg: AdsConfig): boolean {
  if (!cfg.enabled || cfg.frequency <= 0) return false;
  return waterfallOrder(cfg).some(
    ({ config }) => config.enabled && config.vastUrl.trim().length > 0,
  );
}

function sanitize(raw: unknown): AdsConfig {
  const base = structuredClone(DEFAULT_ADS_CONFIG);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<AdsConfig> & {
    exoclick?: Partial<NetworkConfig>;
    hilltopads?: Partial<NetworkConfig>;
  };
  if (typeof r.enabled === "boolean") base.enabled = r.enabled;
  if (r.primary === "exoclick" || r.primary === "hilltopads") {
    base.primary = r.primary;
  }
  for (const id of ["exoclick", "hilltopads"] as const) {
    const n = r[id];
    if (!n) continue;
    if (typeof n.enabled === "boolean") base[id].enabled = n.enabled;
    if (typeof n.vastUrl === "string") base[id].vastUrl = n.vastUrl.trim();
  }
  if (typeof r.frequency === "number" && Number.isFinite(r.frequency)) {
    base.frequency = Math.min(50, Math.max(1, Math.round(r.frequency)));
  }
  if (
    typeof r.requestTimeoutMs === "number" &&
    Number.isFinite(r.requestTimeoutMs)
  ) {
    base.requestTimeoutMs = Math.min(30000, Math.max(500, Math.round(r.requestTimeoutMs)));
  }
  if (typeof r.lockSeconds === "number" && Number.isFinite(r.lockSeconds)) {
    base.lockSeconds = Math.min(30, Math.max(0, Math.round(r.lockSeconds)));
  }
  if (r.contentCategory === "adult" || r.contentCategory === "mainstream") {
    base.contentCategory = r.contentCategory;
  }
  return base;
}

/** Effective config: site-wide defaults + this browser's /admin overrides. */
export function resolveAdsConfig(): AdsConfig {
  if (typeof window === "undefined") return DEFAULT_ADS_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ADS_CONFIG;
    return sanitize(JSON.parse(raw));
  } catch {
    return DEFAULT_ADS_CONFIG;
  }
}

/** Save /admin overrides (this browser only). */
export function saveAdsConfig(cfg: AdsConfig): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitize(cfg)));
  } catch {}
}

/** Remove /admin overrides, back to the site-wide defaults. */
export function clearAdsConfig(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
}
