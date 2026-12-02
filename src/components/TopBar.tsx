"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "@/lib/site";

const PILLS: { href: string; label: string; match: (p: string) => boolean }[] = [
  { href: "/", label: "Home", match: (p) => p === "/" },
  { href: "/desi", label: "Desi", match: (p) => p.startsWith("/desi") },
  { href: "/search", label: "Search", match: (p) => p.startsWith("/search") || p.startsWith("/creator") },
  { href: "/blue-films", label: "Blue Films", match: (p) => p.startsWith("/blue-films") },
];

export default function TopBar() {
  const pathname = usePathname() || "/";
  return (
    <header className="topbar">
      <Link href="/" className="wordmark">
        {SITE_NAME}
      </Link>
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
    </header>
  );
}
