import { describe, expect, it } from "vitest";
import { htmlToText } from "./html-to-text";
import { promptKeywords, rankBrandUrls, scoreUrl } from "./rank";
import { splitSentences } from "./sentences";
import { linksFromHtml, parseSitemap, sitemapsFromRobots } from "./sitemap";

describe("htmlToText", () => {
  const html = `<html><head><title> Pricing  - Acme </title><style>.x{}</style></head><body>
    <nav><a href="/">Home</a> <a href="/pricing">Pricing</a></nav>
    <main>
      <h1>Simple   pricing</h1>
      <p>Every plan includes a <b>7-day</b> free trial.</p>
      <div role="radiogroup">
        <button><span>$15/month</span> <span>Up to 100,000 pageviews</span></button>
        <button hidden><span>$60/month</span> <span>Up to 1,000,000 pageviews</span></button>
      </div>
      <ul><li>EU data isolation</li><li>EU data isolation</li></ul>
      <table><tr><td>Sites</td><td>50</td></tr></table>
      <script>var price = "$999";</script>
      <span aria-hidden="true">decorative</span>
    </main>
    <footer>© Acme</footer>
  </body></html>`;
  const { title, text } = htmlToText(html);

  it("reads the title", () => expect(title).toBe("Pricing - Acme"));

  it("puts each block on its own line and collapses whitespace", () => {
    expect(text.split("\n")).toEqual([
      "Simple pricing",
      "Every plan includes a 7-day free trial.",
      "$15/month Up to 100,000 pageviews",
      "$60/month Up to 1,000,000 pageviews",
      "EU data isolation",
      "Sites 50",
    ]);
  });

  it("drops scripts, nav, footer and aria-hidden content", () => {
    expect(text).not.toMatch(/\$999|Home|© Acme|decorative/);
  });
});

describe("splitSentences", () => {
  it("returns offsets that slice back to the exact sentence", () => {
    const page = "Simple pricing\nEvery plan has a trial. Cancel anytime!\n|\nPrices are in USD.";
    const sentences = splitSentences(page);
    expect(sentences.map((s) => s.text)).toEqual([
      "Simple pricing",
      "Every plan has a trial.",
      "Cancel anytime!",
      "Prices are in USD.",
    ]);
    for (const s of sentences) expect(page.slice(s.start, s.end)).toBe(s.text);
    expect(sentences.map((s) => s.idx)).toEqual([0, 1, 2, 3]);
  });
});

describe("sitemap", () => {
  it("parses urlsets and sitemap indexes", () => {
    expect(
      parseSitemap(`<urlset xmlns="x"><url><loc>https://a.com/</loc></url><url><loc> https://a.com/pricing </loc></url></urlset>`),
    ).toEqual({ urls: ["https://a.com/", "https://a.com/pricing"], sitemaps: [] });
    expect(parseSitemap(`<sitemapindex><sitemap><loc>https://a.com/s-0.xml</loc></sitemap></sitemapindex>`)).toEqual({
      urls: [],
      sitemaps: ["https://a.com/s-0.xml"],
    });
  });

  it("reads sitemaps from robots.txt", () => {
    expect(sitemapsFromRobots("User-agent: *\nDisallow:\nSitemap: https://a.com/sitemap.xml\n")).toEqual([
      "https://a.com/sitemap.xml",
    ]);
  });

  it("keeps same-site links only, without hash or query", () => {
    const html = `<a href="/pricing#plans">p</a><a href="https://www.a.com/about?x=1">a</a><a href="https://b.com/">b</a><a href="mailto:x@a.com">m</a>`;
    expect(linksFromHtml(html, "https://a.com/")).toEqual(["https://a.com/pricing", "https://www.a.com/about"]);
  });
});

describe("ranking", () => {
  it("prefers fact pages over blog and changelog", () => {
    expect(scoreUrl("https://a.com/pricing")).toBeGreaterThan(0);
    expect(scoreUrl("https://a.com/blog/our-pricing-story")).toBeLessThan(0);
    expect(scoreUrl("https://a.com/changelog/new-features")).toBeLessThan(0);
    expect(scoreUrl("https://a.com/brochure.pdf")).toBe(-Infinity);
  });

  it("boosts prompt keywords", () => {
    expect(scoreUrl("https://a.com/cookieless", ["cookieless"])).toBeGreaterThan(scoreUrl("https://a.com/cookieless"));
  });

  it("extracts prompt keywords without stop words or brand names", () => {
    expect(promptKeywords(["How much does Acme Analytics cost?", "Is Acme GDPR compliant?"], ["Acme Analytics"])).toEqual([
      "cost",
      "gdpr",
      "compliant",
    ]);
  });

  it("returns the top N, deduplicated, dropping non-positive scores", () => {
    const urls = ["https://a.com/", "https://a.com/pricing/", "https://a.com/pricing", "https://a.com/blog/x", "https://a.com/features"];
    expect(rankBrandUrls(urls, [], 2)).toEqual(["https://a.com", "https://a.com/pricing"]);
  });
});
