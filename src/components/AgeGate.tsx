"use client";

import { useEffect, useState } from "react";
import { AGE_STORAGE_KEY, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export default function AgeGate() {
  const [state, setState] = useState<"unknown" | "show" | "ok">("unknown");

  useEffect(() => {
    try {
      setState(localStorage.getItem(AGE_STORAGE_KEY) === "1" ? "ok" : "show");
    } catch {
      setState("show");
    }
  }, []);

  if (state !== "show") return null;

  return (
    <div className="gate" role="dialog" aria-modal="true" aria-label="Age verification">
      <div className="gate-bg" aria-hidden="true" />
      <div className="gate-panel">
        <p className="brand-hero">{SITE_NAME}</p>
        <h1 className="gate-title">{SITE_TAGLINE}</h1>
        <p className="gate-sub">This site contains adult content. 18+ only.</p>
        <button
          type="button"
          className="gate-cta"
          onClick={() => {
            try {
              localStorage.setItem(AGE_STORAGE_KEY, "1");
            } catch {}
            setState("ok");
          }}
        >
          Yes, I am 18+
        </button>
        <a className="gate-leave" href="https://www.google.com">
          I am under 18 — leave
        </a>
      </div>
    </div>
  );
}
