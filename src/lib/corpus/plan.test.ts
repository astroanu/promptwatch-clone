import { describe, expect, it } from "vitest";
import { normalizeUrl, planPages } from "./plan";

describe("normalizeUrl", () => {
  it("drops hash, tracking params and trailing slash", () => {
    expect(normalizeUrl("https://a.com/pricing/?utm_source=x&plan=pro#faq")).toBe("https://a.com/pricing?plan=pro");
    expect(normalizeUrl("https://a.com/")).toBe("https://a.com/");
  });

  it("rejects non-http urls", () => {
    expect(normalizeUrl("mailto:x@a.com")).toBeNull();
    expect(normalizeUrl("nope")).toBeNull();
  });
});

describe("planPages", () => {
  const base = { website: "https://www.acme.com", brandSource: "sitemap" as const };

  it("keeps brand pages first and ranks cited pages by answer count", () => {
    const plan = planPages({
      ...base,
      brandUrls: ["https://acme.com/", "https://acme.com/pricing"],
      citationsPerAnswer: [
        ["https://review.com/acme", "https://acme.com/pricing/", "https://acme.com/pricing#x"],
        ["https://review.com/acme", "https://other.com/x"],
      ],
      citedLimit: 10,
    });
    expect(plan).toEqual([
      { url: "https://acme.com/", kind: "brand", source: "sitemap", citedBy: 0 },
      // Cited twice in one answer counts once.
      { url: "https://acme.com/pricing", kind: "brand", source: "sitemap", citedBy: 1 },
      { url: "https://review.com/acme", kind: "third_party", source: "citation", citedBy: 2 },
      { url: "https://other.com/x", kind: "third_party", source: "citation", citedBy: 1 },
    ]);
  });

  it("treats cited pages on the brand domain as brand pages and respects the limit", () => {
    const plan = planPages({
      ...base,
      brandUrls: [],
      citationsPerAnswer: [["https://www.acme.com/faq", "https://app.acme.com/signup", "https://notacme.com/1", "https://x.com/2"]],
      citedLimit: 3,
    });
    expect(plan.map((p) => [p.url, p.kind])).toEqual([
      ["https://www.acme.com/faq", "brand"],
      ["https://app.acme.com/signup", "brand"],
      ["https://notacme.com/1", "third_party"],
    ]);
  });
});
