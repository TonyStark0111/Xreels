"use client";

import { useEffect, useRef, useState } from "react";
import {
  waterfallOrder,
  type AdNetworkId,
  type AdsConfig,
} from "@/lib/ads/config";
import { ping, requestVastAd, type VastAd } from "@/lib/ads/vast";
import { recordStat } from "@/lib/ads/stats";

// ---------------------------------------------------------------------------
// One sponsored slide in the feed, filled by VAST video ads.
//
// Waterfall: the primary network's VAST tag is requested first; on
// no-fill or error the fallback network is tried once. One request per
// network per slide (guarded), so impressions are never duplicated.
//
// Playback follows the feed: the video only plays while this slide is
// the active one, starts muted (autoplay policy), and the user can
// swipe away at any time — leaving early fires the VAST "skip" event
// when the creative provides one. Standard VAST events are tracked:
// impression, creativeView, start, firstQuartile, midpoint,
// thirdQuartile, complete and clicks.
// ---------------------------------------------------------------------------

interface Props {
  active: boolean;
  config: AdsConfig;
}

type Status = "idle" | "loading" | "ready" | "empty";

const NETWORK_LABEL: Record<AdNetworkId, string> = {
  exoclick: "ExoClick",
  hilltopads: "HilltopAds",
};

export default function VastAdSlide({ active, config }: Props) {
  const [status, setStatus] = useState<Status>("idle");
  const [ad, setAd] = useState<VastAd | null>(null);
  const [network, setNetwork] = useState<AdNetworkId | null>(null);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const startedRef = useRef(false);
  const firedRef = useRef<Set<string>>(new Set());
  const completedRef = useRef(false);

  // ---- Waterfall: request primary, fall back once -------------------------
  useEffect(() => {
    if (!active || startedRef.current) return;
    startedRef.current = true;
    setStatus("loading");
    let cancelled = false;

    (async () => {
      for (const { id, config: net } of waterfallOrder(config)) {
        if (!net.enabled || !net.vastUrl.trim()) continue;
        recordStat(id, "requests");
        try {
          const result = await requestVastAd(net.vastUrl.trim(), config.requestTimeoutMs);
          if (cancelled) return;
          if (result) {
            recordStat(id, "fills");
            setAd(result);
            setNetwork(id);
            setStatus("ready");
            return;
          }
          // null = legitimate no-fill; try the fallback.
        } catch {
          recordStat(id, "errors");
          if (cancelled) return;
          // Transport/parse error; try the fallback.
        }
      }
      if (!cancelled) setStatus("empty");
    })();

    return () => {
      cancelled = true;
    };
  }, [active, config]);

  // ---- Play only while this slide is active -------------------------------
  useEffect(() => {
    const video = videoRef.current;
    if (!video || status !== "ready") return;
    if (active) {
      video.play().catch(() => {});
    } else {
      video.pause();
      // Leaving before the end counts as a skip when the creative
      // provides a skip tracker.
      if (
        ad &&
        network &&
        !completedRef.current &&
        firedRef.current.has("start") &&
        !firedRef.current.has("skip")
      ) {
        firedRef.current.add("skip");
        ping(ad.tracking["skip"] || []);
      }
    }
  }, [active, status, ad, network]);

  // ---- Release the media on unmount (no leaks, no ghost audio) ------------
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (video) {
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch {}
      }
    };
  }, []);

  const fireOnce = (key: string, urls: string[]) => {
    if (firedRef.current.has(key)) return;
    firedRef.current.add(key);
    if (urls.length) ping(urls);
  };

  const onPlay = () => {
    if (!ad || !network) return;
    if (!firedRef.current.has("impression")) {
      firedRef.current.add("impression");
      ping(ad.impressions);
      recordStat(network, "impressions");
    }
    fireOnce("creativeView", ad.tracking["creativeView"] || []);
    if (!firedRef.current.has("start")) {
      firedRef.current.add("start");
      ping(ad.tracking["start"] || []);
      recordStat(network, "starts");
    }
  };

  const onTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || !ad || !network) return;
    const duration = video.duration || ad.durationSec;
    if (!duration || !Number.isFinite(duration)) return;
    const ratio = video.currentTime / duration;
    setProgress(Math.min(1, ratio));
    const quartiles: [number, string, "firstQuartile" | "midpoint" | "thirdQuartile"][] = [
      [0.25, "firstQuartile", "firstQuartile"],
      [0.5, "midpoint", "midpoint"],
      [0.75, "thirdQuartile", "thirdQuartile"],
    ];
    for (const [at, event, statKey] of quartiles) {
      if (ratio >= at && !firedRef.current.has(event)) {
        firedRef.current.add(event);
        ping(ad.tracking[event] || []);
        recordStat(network, statKey);
      }
    }
  };

  const onEnded = () => {
    if (!ad || !network || completedRef.current) return;
    completedRef.current = true;
    setProgress(1);
    fireOnce("complete", ad.tracking["complete"] || []);
    recordStat(network, "completes");
  };

  const onClick = () => {
    if (!ad || !network || !ad.clickThrough) return;
    ping([...(ad.tracking["click"] || []), ...ad.clickTracking]);
    recordStat(network, "clicks");
    window.open(ad.clickThrough, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="vad-fill">
      <span className="vad-chip">Sponsored</span>

      {status === "ready" && ad && (
        <>
          <video
            ref={videoRef}
            className="vad-video"
            src={ad.media.src}
            muted={muted}
            playsInline
            autoPlay={active}
            preload="auto"
            onPlay={onPlay}
            onTimeUpdate={onTimeUpdate}
            onEnded={onEnded}
            onClick={onClick}
          />
          <div className="vad-meta">
            <span className="vad-network">
              Ad{network ? ` · ${NETWORK_LABEL[network]}` : ""}
              {ad.system ? ` · ${ad.system}` : ""}
            </span>
            {ad.clickThrough && (
              <button type="button" className="vad-cta" onClick={onClick}>
                Learn more
              </button>
            )}
          </div>
          <button
            type="button"
            className="vad-mute"
            aria-label={muted ? "Unmute ad" : "Mute ad"}
            onClick={() => {
              setMuted((m) => !m);
              if (videoRef.current) videoRef.current.muted = !muted;
            }}
          >
            {muted ? "🔇" : "🔊"}
          </button>
          <div className="vad-progress" aria-hidden="true">
            <div
              className="vad-progress-bar"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </>
      )}

      {status === "loading" && <p className="vad-note">Loading ad…</p>}
      {status === "empty" && (
        <p className="vad-note">No ad right now — swipe to keep watching</p>
      )}
      {status === "idle" && <p className="vad-note">Advertisement</p>}
    </div>
  );
}
