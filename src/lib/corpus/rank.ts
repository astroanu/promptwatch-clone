// Path words that usually lead to pages stating checkable facts about the brand.
const FACT_WORDS: Record<string, number> = {
  pricing: 12, price: 10, plans: 10, plan: 6, billing: 6, trial: 6, free: 6,
  features: 10, feature: 8, product: 6, integrations: 8, integration: 6,
  compliance: 8, gdpr: 8, ccpa: 6, privacy: 8, security: 8, data: 6, dpa: 5,
  about: 8, company: 6, faq: 8, faqs: 8, why: 5, how: 4, vs: 4, compare: 4,
  terms: 3, legal: 3, support: 3,
};

// Sections that are mostly marketing content or noise, not product facts.
const NOISE_SECTIONS = new Set([
  "blog", "changelog", "podcast", "podcasts", "author", "authors", "learn", "news", "press",
  "careers", "jobs", "tag", "tags", "category", "categories", "events", "webinars", "resources",
  "case-studies", "customers", "glossary", "api", "docs", "help", "community", "affiliates",
]);

const STOP = new Set([
  "what", "which", "does", "with", "have", "that", "this", "from", "your", "about", "best", "should",
  "choose", "where", "there", "their", "they", "them", "than", "then", "when", "into", "much",
]);

/** Distinct lowercase words (4+ letters) from the prompts, minus common words and brand names. */
export function promptKeywords(prompts: string[], exclude: string[] = []): string[] {
  const skip = new Set([...STOP, ...exclude.flatMap((n) => n.toLowerCase().split(/\W+/))]);
  const words = prompts.flatMap((p) => p.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  return [...new Set(words.filter((w) => !skip.has(w)))];
}

/**
 * Scores a brand URL by how likely it is to state product facts.
 * Exported for tests and for showing the score in the UI.
 */
export function scoreUrl(url: string, keywords: string[] = []): number {
  let path: string;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {
    return -Infinity;
  }
  const segments = path.split("/").filter(Boolean);
  if (segments.length === 0) return 15; // homepage
  if (/\.(pdf|xml|json|zip|png|jpe?g|gif|svg|webp|mp4|mp3)$/.test(path)) return -Infinity;

  const words = segments.join("-").split(/[^a-z0-9]+/).filter(Boolean);
  let score = 0;
  for (const w of words) score += FACT_WORDS[w] ?? 0;
  for (const k of keywords) if (words.includes(k)) score += 3;
  if (NOISE_SECTIONS.has(segments[0])) score -= 25;
  score -= (segments.length - 1) * 2; // deeper pages are more specific, usually less central
  return score;
}

/** Top `limit` brand URLs by score, deduplicated. Ties keep sitemap order. */
export function rankBrandUrls(urls: string[], keywords: string[], limit: number): string[] {
  const unique = [...new Set(urls.map((u) => u.replace(/\/$/, "") || u))];
  return unique
    .map((url, i) => ({ url, i, score: scoreUrl(url, keywords) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.url);
}
