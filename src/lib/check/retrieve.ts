/**
 * Keyword retrieval (BM25) over page sentences. No embeddings: cheap, deterministic and
 * easy to explain. Two tweaks make it work for product facts:
 * - numbers are normalized ("200K", "200,000" -> "200000"; "$15" -> "15")
 * - words are cut to a 5-letter stem, so "Canadian"/"Canada" and "cookies"/"cookie-free" match.
 */

const STOP = new Set(
  "a an and are as at be by can do does for from has have in is it its it's of on or our that the their this to was we with you your not no yes all any per via".split(
    " ",
  ),
);

export function normalizeNumbers(text: string): string {
  return text
    .replace(/(\d),(?=\d{3}\b)/g, "$1") // 200,000 -> 200000
    .replace(/(\d+(?:\.\d+)?)\s*(k|thousand)\b/gi, (_, n) => String(Math.round(Number(n) * 1e3)))
    .replace(/(\d+(?:\.\d+)?)\s*(m|mm|million)\b/gi, (_, n) => String(Math.round(Number(n) * 1e6)))
    .replace(/(\d+(?:\.\d+)?)\s*(b|billion)\b/gi, (_, n) => String(Math.round(Number(n) * 1e9)));
}

export function tokenize(text: string, exclude: Set<string> = new Set()): string[] {
  const words = normalizeNumbers(text.toLowerCase()).match(/[a-z]+|\d+(?:\.\d+)?/g) ?? [];
  const out: string[] = [];
  for (const w of words) {
    if (STOP.has(w) || exclude.has(w)) continue;
    if (/^\d/.test(w)) out.push(w);
    else if (w.length >= 3) out.push(w.slice(0, 5));
  }
  return out;
}

export interface Doc {
  /** Caller's id for the sentence. */
  id: number;
  text: string;
}

export class Bm25Index {
  private readonly docs: { id: number; tf: Map<string, number>; len: number }[];
  private readonly df = new Map<string, number>();
  private readonly avgLen: number;

  constructor(
    docs: Doc[],
    private readonly exclude: Set<string> = new Set(),
    private readonly k1 = 1.2,
    private readonly b = 0.75,
  ) {
    this.docs = docs.map((d) => {
      const tokens = tokenize(d.text, exclude);
      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { id: d.id, tf, len: tokens.length };
    });
    this.avgLen = this.docs.reduce((s, d) => s + d.len, 0) / Math.max(1, this.docs.length);
  }

  /** Doc ids with a positive score, best first. */
  search(query: string, limit: number, filter?: (id: number) => boolean): { id: number; score: number }[] {
    const terms = [...new Set(tokenize(query, this.exclude))];
    const n = this.docs.length;
    const scored: { id: number; score: number }[] = [];
    for (const d of this.docs) {
      if (filter && !filter(d.id)) continue;
      let score = 0;
      for (const t of terms) {
        const f = d.tf.get(t);
        if (!f) continue;
        const df = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * d.len) / this.avgLen));
      }
      if (score > 0) scored.push({ id: d.id, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
  }
}
