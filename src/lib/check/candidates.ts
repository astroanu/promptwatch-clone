import type { Bm25Index } from "./retrieve";

export interface CorpusSentence {
  id: number;
  pageId: number;
  idx: number;
  text: string;
}

export interface CorpusPage {
  id: number;
  kind: "brand" | "third_party";
  url: string;
  title: string | null;
}

export interface Passage {
  page: CorpusPage;
  sentences: CorpusSentence[];
}

export const LIMITS = { brandHits: 12, thirdPartyHits: 8, perPage: 9 };

/**
 * Picks the sentences the judge reads for one claim: the best BM25 hits on brand pages and
 * on third-party pages (separate budgets, so review sites can't crowd out the brand), each
 * with one sentence of context either side. Boilerplate repeated across pages is kept once.
 */
export function buildPassages(
  query: string,
  index: Bm25Index,
  sentences: Map<number, CorpusSentence>,
  pageSentences: Map<number, CorpusSentence[]>,
  pages: Map<number, CorpusPage>,
  limits = LIMITS,
): Passage[] {
  const isKind = (kind: CorpusPage["kind"]) => (id: number) => pages.get(sentences.get(id)!.pageId)?.kind === kind;
  const hits = [
    ...pickDistinct(index.search(query, 60, isKind("brand")), sentences, limits.brandHits),
    ...pickDistinct(index.search(query, 60, isKind("third_party")), sentences, limits.thirdPartyHits),
  ];

  const chosen = new Map<number, Set<number>>(); // pageId -> sentence idx
  const pageScore = new Map<number, number>();
  for (const { id, score } of hits) {
    const s = sentences.get(id)!;
    const set = chosen.get(s.pageId) ?? new Set<number>();
    if (set.size >= limits.perPage) continue;
    for (const idx of [s.idx - 1, s.idx, s.idx + 1]) if (idx >= 0) set.add(idx);
    chosen.set(s.pageId, set);
    pageScore.set(s.pageId, Math.max(pageScore.get(s.pageId) ?? 0, score));
  }

  return [...chosen]
    .map(([pageId, idxs]) => ({
      page: pages.get(pageId)!,
      sentences: (pageSentences.get(pageId) ?? []).filter((s) => idxs.has(s.idx)),
      score: pageScore.get(pageId) ?? 0,
    }))
    .sort((a, b) => (a.page.kind === b.page.kind ? b.score - a.score : a.page.kind === "brand" ? -1 : 1))
    .map(({ page, sentences }) => ({ page, sentences }));
}

/** Top hits, skipping sentences whose text already appeared (site-wide boilerplate). */
function pickDistinct(
  hits: { id: number; score: number }[],
  sentences: Map<number, CorpusSentence>,
  limit: number,
): { id: number; score: number }[] {
  const seen = new Set<string>();
  const out: { id: number; score: number }[] = [];
  for (const h of hits) {
    const key = sentences.get(h.id)!.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(h);
    if (out.length >= limit) break;
  }
  return out;
}

/** The text the judge sees: pages with their candidate sentences, each tagged with its id. */
export function renderPassages(passages: Passage[]): string {
  return passages
    .map(({ page, sentences }) => {
      const head = `## Page ${page.id} (${page.kind === "brand" ? "brand's own site" : "third-party"}): ${page.url}${page.title ? ` | ${page.title}` : ""}`;
      return [head, ...sentences.map((s) => `[S${s.id}] ${s.text}`)].join("\n");
    })
    .join("\n\n");
}
