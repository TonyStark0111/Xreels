"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { SITE_NAME } from "@/lib/site";
import {
  readQuality,
  saveQuality,
  type Quality,
} from "@/lib/quality";

const QUALITY_PILLS: { value: Quality; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "hd", label: "HD" },
  { value: "sd", label: "SD · Data saver" },
];

const PILLS: { href: string; label: string; match: (p: string) => boolean }[] = [
  { href: "/", label: "Home", match: (p) => p === "/" },
  { href: "/desi", label: "Desi", match: (p) => p.startsWith("/desi") },
  { href: "/search", label: "Search", match: (p) => p.startsWith("/search") || p.startsWith("/creator") },
  { href: "/blue-films", label: "Blue Films", match: (p) => p.startsWith("/blue-films") },
];

export default function TopBar() {
  const pathname = usePathname() || "/";
  const [quality, setQuality] = useState<Quality>("auto");
  useEffect(() => {
    setQuality(readQuality());
  }, []);
  const isFeedPage =
    pathname === "/" ||
    pathname.startsWith("/desi") ||
    pathname.startsWith("/search") ||
    pathname.startsWith("/creator");
  return (
    <header className="topbar">
      <Link href="/" className="wordmark">
        {SITE_NAME}
      </Link>
      <div className="pills-wrap">
        <nav className="pills" aria-label="Sections">
          {PILLS.map((pill) => (
            <Link
              key={pill.href}
              href={pill.href}
              className={`pill${pill.match(pathname) ? " is-active" : ""}`}
            >
              {pill.label}
            </Link>
          ))}
        </nav>
        {isFeedPage && (
          <div className="quality-row" aria-label="Video quality">
            <span className="quality-label">Quality</span>
            {QUALITY_PILLS.map((pill) => (
              <button
                key={pill.value}
                type="button"
                className={`pill pill--quality${quality === pill.value ? " is-active" : ""}`}
                onClick={() => {
                  setQuality(pill.value);
                  saveQuality(pill.value);
                }}
              >
                {pill.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
