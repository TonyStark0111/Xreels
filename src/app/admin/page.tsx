"use client";

import { useEffect, useState } from "react";
import {
  clearAdsConfig,
  resolveAdsConfig,
  saveAdsConfig,
  type AdNetworkId,
  type AdsConfig,
} from "@/lib/ads/config";
import { fillRate, readStats, resetStats, type AllStats } from "@/lib/ads/stats";

// ---------------------------------------------------------------------------
// /admin — advertising dashboard.
//
// Settings are stored ONLY in this browser's localStorage. No account
// passwords are asked for or stored anywhere; the VAST tag URLs are
// the publisher's own public tag URLs. Because this site has no
// database, dashboard settings apply to this browser — for site-wide
// settings use the NEXT_PUBLIC_* env vars or the defaults in
// src/lib/ads/config.ts (see ADS-SETUP.md).
//
// Statistics are this browser's real VAST events (requests, fills,
// impressions, quartiles, completions, clicks). Revenue is NOT shown:
// a VAST tag carries no revenue data, so earnings live only in the
// ExoClick / HilltopAds publisher panels.
// ---------------------------------------------------------------------------

const NETWORKS: { id: AdNetworkId; label: string }[] = [
  { id: "exoclick", label: "ExoClick" },
  { id: "hilltopads", label: "HilltopAds" },
];

interface TestResult {
  ok: boolean;
  verdict?: string;
  error?: string;
  first?: { adCount: number; mediaFileCount: number; durations: string[] };
}

export default function AdminPage() {
  const [cfg, setCfg] = useState<AdsConfig | null>(null);
  const [stats, setStats] = useState<AllStats | null>(null);
  const [savedNote, setSavedNote] = useState("");
  const [testing, setTesting] = useState<AdNetworkId | null>(null);
  const [testResults, setTestResults] = useState<Partial<Record<AdNetworkId, TestResult>>>({});

  useEffect(() => {
    setCfg(resolveAdsConfig());
    setStats(readStats());
  }, []);

  if (!cfg) return <main className="admin-wrap"><p>Loading…</p></main>;

  const set = (patch: Partial<AdsConfig>) => setCfg({ ...cfg, ...patch });
  const setNet = (id: AdNetworkId, patch: Partial<AdsConfig["exoclick"]>) =>
    setCfg({ ...cfg, [id]: { ...cfg[id], ...patch } });

  const onSave = () => {
    saveAdsConfig(cfg);
    setSavedNote("Saved in this browser. Open the feed to see it take effect.");
    setTimeout(() => setSavedNote(""), 3000);
  };

  const onResetDefaults = () => {
    clearAdsConfig();
    setCfg(resolveAdsConfig());
    setSavedNote("Dashboard overrides cleared — site defaults are in effect.");
    setTimeout(() => setSavedNote(""), 3000);
  };

  const onTest = async (id: AdNetworkId) => {
    const url = cfg[id].vastUrl.trim();
    if (!url) {
      setTestResults((r) => ({ ...r, [id]: { ok: false, error: "Paste a VAST tag URL first." } }));
      return;
    }
    setTesting(id);
    try {
      const res = await fetch("/api/ads/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json()) as TestResult;
      setTestResults((r) => ({ ...r, [id]: data }));
    } catch {
      setTestResults((r) => ({ ...r, [id]: { ok: false, error: "Test request failed." } }));
    } finally {
      setTesting(null);
    }
  };

  return (
    <main className="admin-wrap">
      <h1 className="admin-title">Advertising</h1>
      <p className="admin-sub">
        VAST video ads between reels. Settings save in this browser only —
        for site-wide settings use the env vars or defaults described in
        ADS-SETUP.md. No account passwords are used or stored.
      </p>

      <section className="admin-card">
        <label className="admin-row">
          <span>Ad system</span>
          <button
            type="button"
            className={`admin-toggle${cfg.enabled ? " on" : ""}`}
            onClick={() => set({ enabled: !cfg.enabled })}
          >
            {cfg.enabled ? "Enabled" : "Disabled"}
          </button>
        </label>

        <div className="admin-row">
          <span>Primary network (fallback is the other one)</span>
          <div className="admin-pills">
            {NETWORKS.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`admin-pill${cfg.primary === n.id ? " on" : ""}`}
                onClick={() => set({ primary: n.id })}
              >
                {n.label}
              </button>
            ))}
          </div>
        </div>

        <div className="admin-row">
          <span>Content category</span>
          <div className="admin-pills">
            {(["adult", "mainstream"] as const).map((c) => (
              <button
                key={c}
                type="button"
                className={`admin-pill${cfg.contentCategory === c ? " on" : ""}`}
                onClick={() => set({ contentCategory: c })}
              >
                {c === "adult" ? "Adult / 18+" : "Mainstream"}
              </button>
            ))}
          </div>
        </div>

        <label className="admin-row">
          <span>Ad frequency — one ad after every N reels</span>
          <input
            className="admin-num"
            type="number"
            min={1}
            max={50}
            value={cfg.frequency}
            onChange={(e) => set({ frequency: Number(e.target.value) || 6 })}
          />
        </label>

        <label className="admin-row">
          <span>Request timeout per network (ms)</span>
          <input
            className="admin-num"
            type="number"
            min={500}
            max={30000}
            step={500}
            value={cfg.requestTimeoutMs}
            onChange={(e) => set({ requestTimeoutMs: Number(e.target.value) || 4000 })}
          />
        </label>

        <label className="admin-row">
          <span>Swipe lock when an ad starts playing (seconds, 0 = off)</span>
          <input
            className="admin-num"
            type="number"
            min={0}
            max={30}
            value={cfg.lockSeconds}
            onChange={(e) => set({ lockSeconds: Number(e.target.value) || 0 })}
          />
        </label>
      </section>

      {NETWORKS.map((n) => {
        const net = cfg[n.id];
        const result = testResults[n.id];
        return (
          <section className="admin-card" key={n.id}>
            <div className="admin-row">
              <strong>{n.label} {cfg.primary === n.id ? "(primary)" : "(fallback)"}</strong>
              <button
                type="button"
                className={`admin-toggle${net.enabled ? " on" : ""}`}
                onClick={() => setNet(n.id, { enabled: !net.enabled })}
              >
                {net.enabled ? "Enabled" : "Disabled"}
              </button>
            </div>
            <label className="admin-label">
              {n.label} VAST tag URL
              <input
                className="admin-input"
                type="url"
                placeholder="https://… (your own VAST tag URL)"
                value={net.vastUrl}
                onChange={(e) => setNet(n.id, { vastUrl: e.target.value })}
              />
            </label>
            <div className="admin-row">
              <button
                type="button"
                className="admin-btn"
                disabled={testing === n.id}
                onClick={() => onTest(n.id)}
              >
                {testing === n.id ? "Testing…" : "Test VAST response"}
              </button>
              {result && (
                <span className={result.ok ? "admin-ok" : "admin-err"}>
                  {result.error ||
                    result.verdict ||
                    (result.ok ? "VAST OK" : "No usable VAST")}
                  {result.first
                    ? ` (ads: ${result.first.adCount}, media files: ${result.first.mediaFileCount}${result.first.durations.length ? `, duration: ${result.first.durations.join(", ")}` : ""})`
                    : ""}
                </span>
              )}
            </div>
          </section>
        );
      })}

      <div className="admin-actions">
        <button type="button" className="admin-btn primary" onClick={onSave}>
          Save settings
        </button>
        <button type="button" className="admin-btn" onClick={onResetDefaults}>
          Reset to site defaults
        </button>
        {savedNote && <span className="admin-ok">{savedNote}</span>}
      </div>

      <section className="admin-card">
        <div className="admin-row">
          <strong>Statistics (this browser)</strong>
          <button
            type="button"
            className="admin-btn"
            onClick={() => {
              resetStats();
              setStats(readStats());
            }}
          >
            Reset stats
          </button>
        </div>
        {stats && (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Network</th><th>Requests</th><th>Fills</th><th>Fill rate</th>
                <th>Impressions</th><th>Starts</th><th>25%</th><th>50%</th>
                <th>75%</th><th>Completes</th><th>Clicks</th><th>Errors</th>
              </tr>
            </thead>
            <tbody>
              {NETWORKS.map((n) => {
                const s = stats[n.id];
                return (
                  <tr key={n.id}>
                    <td>{n.label}</td><td>{s.requests}</td><td>{s.fills}</td>
                    <td>{fillRate(s)}%</td><td>{s.impressions}</td><td>{s.starts}</td>
                    <td>{s.firstQuartile}</td><td>{s.midpoint}</td>
                    <td>{s.thirdQuartile}</td><td>{s.completes}</td>
                    <td>{s.clicks}</td><td>{s.errors}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="admin-sub">
          Revenue is not shown here: a VAST tag carries no revenue data, so
          earnings are only reliable in your ExoClick and HilltopAds
          publisher panels.
        </p>
      </section>
    </main>
  );
}
