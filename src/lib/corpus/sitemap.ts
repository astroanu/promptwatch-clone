import * as cheerio from "cheerio";

export interface ParsedSitemap {
  /** Page URLs from a <urlset>. */
  urls: string[];
  /** Child sitemaps from a <sitemapindex>. */
  sitemaps: string[];
}

export function parseSitemap(xml: string): ParsedSitemap {
  const $ = cheerio.load(xml, { xml: true });
  const locs = (sel: string) =>
    $(sel)
      .map((_, el) => $(el).text().trim())
      .get()
      .filter(Boolean);
  return { urls: locs("urlset > url > loc"), sitemaps: locs("sitemapindex > sitemap > loc") };
}

/** "Sitemap: https://..." lines from robots.txt. */
export function sitemapsFromRobots(robots: string): string[] {
  return robots
    .split("\n")
    .map((l) => l.match(/^\s*sitemap:\s*(\S+)/i)?.[1])
    .filter((u): u is string => Boolean(u));
}

/** Same-site links from a page, absolute, without hash or query. */
export function linksFromHtml(html: string, baseUrl: string): string[] {
  const $ = cheerio.load(html);
  const base = new URL(baseUrl);
  const out = new Set<string>();
  $("a[href]").each((_, el) => {
    try {
      const u = new URL($(el).attr("href")!, base);
      if (u.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) return;
      if (!/^https?:$/.test(u.protocol)) return;
      u.hash = "";
      u.search = "";
      out.add(u.toString());
    } catch {
      // ignore malformed hrefs
    }
  });
  return [...out];
}
