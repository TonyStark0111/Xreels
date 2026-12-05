"use client";

import { useEffect, useRef, useState } from "react";
import {
  AD_MODE,
  AD_NETWORK_SNIPPET,
  AD_SMARTLINK_URL,
  HOUSE_AD_URL,
  PROMO_BUTTON,
  PROMO_HEADLINE,
  PROMO_TEXT,
} from "@/lib/ads";
import { SITE_NAME } from "@/lib/site";

// ---------------------------------------------------------------------------
// One in-feed ad slide's content (ReelFeed wraps it in the .slide
// shell). What fills it is decided by src/lib/ads.ts: a network
// zone snippet, a smartlink promo, or the house promo. Network
// snippets are injected only when the slide first becomes active —
// that is how the networks' script zones behave correctly inside
// an endless feed.
// ---------------------------------------------------------------------------

type Mode = "network" | "smartlink" | "house";

function resolveMode(): Mode {
  if (AD_MODE === "network" && AD_NETWORK_SNIPPET.trim()) return "network";
  if (AD_MODE === "smartlink" && AD_SMARTLINK_URL.trim()) return "smartlink";
  return "house";
}

/** Inject a network's zone snippet so its scripts actually run. */
function injectSnippet(container: HTMLElement, html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const node of Array.from(doc.body.childNodes)) {
    if (node.nodeName === "SCRIPT") {
      const src = node as HTMLScriptElement;
      const el = document.createElement("script");
      for (const attr of Array.from(src.attributes)) {
        el.setAttribute(attr.name, attr.value);
      }
      el.text = src.text;
      container.appendChild(el);
    } else {
      container.appendChild(document.importNode(node, true));
    }
  }
}

export default function AdSlide({ active }: { active: boolean }) {
  const mode = resolveMode();
  const netRef = useRef<HTMLDivElement>(null);
  const injectedRef = useRef(false);
  const [shared, setShared] = useState(false);
  // If the network returns no ad for this slide, fall back to the
  // house promo rather than leaving a blank slide.
  const [noFill, setNoFill] = useState(false);

  useEffect(() => {
    if (mode !== "network" || !active || injectedRef.current) return;
    const box = netRef.current;
    if (!box) return;
    injectedRef.current = true;
    injectSnippet(box, AD_NETWORK_SNIPPET);
    const timer = setTimeout(() => {
      const ins = box.querySelector("ins");
      const filled =
        !!box.querySelector("iframe") ||
        (!!ins && ins.childElementCount > 0);
      if (!filled) setNoFill(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, [mode, active]);

  const onShare = async () => {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ url });
        return;
      }
      throw new Error("no-share");
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setShared(true);
        setTimeout(() => setShared(false), 1800);
      } catch {}
    }
  };

  if (mode === "network" && !noFill) {
    return (
      <div className="ad-fill">
        <span className="ad-chip">Ad</span>
        <div className="ad-net" ref={netRef} />
      </div>
    );
  }

  const promo = (
    <>
      <span className="ad-chip">{mode === "smartlink" ? "Sponsored" : "Ad"}</span>
      <div className="ad-card">
        <div className="ad-logo">{SITE_NAME}</div>
        <h2 className="ad-headline">{PROMO_HEADLINE}</h2>
        <p className="ad-text">{PROMO_TEXT}</p>
        {(mode === "house" || noFill) && !HOUSE_AD_URL ? (
          <button type="button" className="ad-cta" onClick={onShare}>
            {shared ? "Link copied" : "Share xreels"}
          </button>
        ) : (
          <span className="ad-cta">{PROMO_BUTTON}</span>
        )}
      </div>
    </>
  );

  if (mode === "smartlink") {
    return (
      <a
        className="ad-fill ad-link"
        href={AD_SMARTLINK_URL}
        target="_blank"
        rel="sponsored noopener noreferrer"
        aria-label="Sponsored"
      >
        {promo}
      </a>
    );
  }
  if (HOUSE_AD_URL) {
    return (
      <a
        className="ad-fill ad-link"
        href={HOUSE_AD_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Promotion"
      >
        {promo}
      </a>
    );
  }
  return <div className="ad-fill">{promo}</div>;
}
