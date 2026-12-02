import type { ClaimCategory, Grouping } from "./schemas";

export interface ClaimForGrouping {
  id: number;
  claim: string;
  category: ClaimCategory;
}

export interface FinalGroup {
  canonical: string;
  category: ClaimCategory;
  topicKey: string;
  polarity: "affirms" | "denies";
  claimIds: number[];
}

/**
 * Makes the model's grouping safe to store: unknown ids are dropped, an id listed twice
 * stays in its first group, empty groups are removed, and any claim the model forgot
 * becomes its own group.
 */
export function reconcileGroups(claims: ClaimForGrouping[], grouping: Grouping): FinalGroup[] {
  const known = new Map(claims.map((c) => [c.id, c]));
  const assigned = new Set<number>();
  const out: FinalGroup[] = [];

  for (const g of grouping.groups) {
    const ids = g.claimIds.filter((id) => known.has(id) && !assigned.has(id));
    if (ids.length === 0) continue;
    ids.forEach((id) => assigned.add(id));
    out.push({ ...g, topicKey: normalizeTopicKey(g.topicKey), claimIds: ids });
  }

  for (const c of claims) {
    if (assigned.has(c.id)) continue;
    out.push({
      canonical: c.claim,
      category: c.category,
      topicKey: normalizeTopicKey(c.claim),
      polarity: "affirms",
      claimIds: [c.id],
    });
  }
  return out;
}

export function normalizeTopicKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

/**
 * Topic keys answered by more than one group: the answers disagree on that question
 * (a different value, like 7-day vs 30-day trial, or opposite polarity). Value: group count.
 */
export function conflictingTopics(groups: Pick<FinalGroup, "topicKey">[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const g of groups) counts.set(g.topicKey, (counts.get(g.topicKey) ?? 0) + 1);
  return new Map([...counts].filter(([, n]) => n > 1));
}

/** Topic keys that have both an affirming and a denying group: opposite claims. */
export function oppositeTopics(groups: Pick<FinalGroup, "topicKey" | "polarity">[]): Set<string> {
  const seen = new Map<string, Set<string>>();
  for (const g of groups) {
    const set = seen.get(g.topicKey) ?? new Set<string>();
    set.add(g.polarity);
    seen.set(g.topicKey, set);
  }
  return new Set([...seen].filter(([, p]) => p.size > 1).map(([k]) => k));
}
