import type { PageKind, PageSource } from "@/db/schema";

export interface PlannedPage {
  url: string;
  kind: PageKind;
  source: PageSource;
  citedBy: number;
}

/** Drops hash, tracking params and trailing slash so the same page isn't fetched twice. */
export function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|ref$|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
    }
    if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, "");
    return u.toString();
  } catch {
    return null;
  }
}

const host = (url: string) => new URL(url).hostname.replace(/^www\./, "");

/** The brand's domain or any subdomain of it (app.acme.com belongs to acme.com). */
export function isBrandHost(url: string, brandHost: string): boolean {
  const h = host(url);
  return h === brandHost || h.endsWith(`.${brandHost}`);
}

/**
 * Brand pages first (already ranked), then cited pages ranked by how many answers cite them.
 * A cited URL on the brand's domain becomes a brand page.
 */
export function planPages(opts: {
  website: string;
  brandUrls: string[];
  brandSource: PageSource;
  /** Citations per answer; each inner array is one answer. */
  citationsPerAnswer: string[][];
  citedLimit: number;
}): PlannedPage[] {
  const brandHost = host(opts.website);
  const planned = new Map<string, PlannedPage>();

  for (const raw of opts.brandUrls) {
    const url = normalizeUrl(raw);
    if (url && !planned.has(url)) planned.set(url, { url, kind: "brand", source: opts.brandSource, citedBy: 0 });
  }

  // Count each URL once per answer.
  const counts = new Map<string, number>();
  for (const answer of opts.citationsPerAnswer) {
    const unique = new Set(answer.map(normalizeUrl).filter((u): u is string => u !== null));
    for (const url of unique) counts.set(url, (counts.get(url) ?? 0) + 1);
  }

  const cited = [...counts].sort((a, b) => b[1] - a[1]);
  let added = 0;
  for (const [url, n] of cited) {
    const existing = planned.get(url);
    if (existing) {
      existing.citedBy = n;
      continue;
    }
    if (added >= opts.citedLimit) continue;
    planned.set(url, { url, kind: isBrandHost(url, brandHost) ? "brand" : "third_party", source: "citation", citedBy: n });
    added++;
  }

  return [...planned.values()];
}
