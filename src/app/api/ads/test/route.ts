import { NextRequest, NextResponse } from "next/server";

// ---------------------------------------------------------------------------
// POST /api/ads/test  { url: string }
//
// Server-side VAST tag check for the /admin dashboard: fetches the
// publisher's VAST URL from the server (no browser CORS limits),
// follows one level of Wrapper, and reports what came back — ad count,
// media files, durations — so a bad tag (an HTML page, a plain script,
// an empty VAST) is obvious before it goes into the feed.
// ---------------------------------------------------------------------------

export const dynamic = "force-dynamic";
// Edge runtime so the same source also builds for Cloudflare Pages
// (@cloudflare/next-on-pages). All handlers here are fetch-only.
export const runtime = "edge";

const UA =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";

async function fetchText(url: string, timeoutMs: number): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      next: { revalidate: 0 },
      signal: controller.signal,
      headers: { "User-Agent": UA, Accept: "application/xml,text/xml,*/*" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function summarise(xml: string) {
  const isVast = /<VAST[\s>]/i.test(xml);
  const adCount = (xml.match(/<Ad[\s>]/g) || []).length;
  const hasWrapper = /<Wrapper[\s>]/i.test(xml);
  const wrapperUri = xml.match(
    /<VASTAdTagURI>(?:<!\[CDATA\[)?\s*([^<\]]+)/i,
  )?.[1]?.trim();
  const mediaFiles = Array.from(
    xml.matchAll(/<MediaFile([^>]*)>([\s\S]*?)<\/MediaFile>/g),
  ).map((m) => ({
    attributes: m[1].trim(),
    src: m[2].replace(/<!\[CDATA\[|\]\]>/g, "").trim(),
  }));
  const durations = Array.from(xml.matchAll(/<Duration>([^<]+)/g)).map(
    (m) => m[1].trim(),
  );
  const impressions = (xml.match(/<Impression[\s>]/g) || []).length;
  return {
    isVast,
    adCount,
    hasWrapper,
    wrapperUri: wrapperUri || null,
    mediaFileCount: mediaFiles.length,
    mediaFiles: mediaFiles.slice(0, 8),
    durations,
    impressionTrackers: impressions,
  };
}

export async function POST(req: NextRequest) {
  let url = "";
  try {
    const body = (await req.json()) as { url?: string };
    url = (body.url || "").trim();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }
  if (!/^https:\/\//i.test(url)) {
    return NextResponse.json(
      { ok: false, error: "Enter a full https:// VAST tag URL" },
      { status: 400 },
    );
  }

  try {
    const xml = await fetchText(url, 8000);
    const first = summarise(xml);
    let second = null;
    if (first.hasWrapper && first.wrapperUri) {
      try {
        const wrapped = await fetchText(first.wrapperUri, 8000);
        second = summarise(wrapped);
      } catch (e) {
        second = { error: e instanceof Error ? e.message : "Wrapper fetch failed" };
      }
    }
    const effective = second && !("error" in second) ? second : first;
    const ok =
      first.isVast && (effective.mediaFileCount > 0 || first.adCount > 0);
    return NextResponse.json({
      ok,
      verdict: !first.isVast
        ? "The URL did not return a VAST document (it may be a script tag or a web page, not a VAST tag)."
        : effective.mediaFileCount > 0
          ? "VAST returned with playable media files."
          : first.adCount > 0
            ? "VAST returned an ad but no media files were found in the first document."
            : "VAST returned no ads (no-fill at test time). The tag format is valid; the network simply had nothing to show for this request.",
      first,
      wrapper: second,
    });
  } catch (e) {
    return NextResponse.json({
      ok: false,
      error: e instanceof Error ? e.message : "Fetch failed",
    });
  }
}
