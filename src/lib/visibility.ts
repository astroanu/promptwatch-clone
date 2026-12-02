import type { Run } from "@/db/schema";

export interface ProviderVisibility {
  provider: string;
  model: string;
  answered: number;
  mentioned: number;
  failed: number;
  pending: number;
  /** mentioned / answered, null when nothing answered yet. */
  visibility: number | null;
  costUsd: number;
}

type RunLike = Pick<Run, "provider" | "model" | "status" | "brandMentioned" | "costUsd">;

/**
 * Visibility per provider: share of successful answers that mention the brand.
 * Failed runs are excluded from the denominator, since they produced no answer.
 */
export function visibilityByProvider(runs: RunLike[]): ProviderVisibility[] {
  const map = new Map<string, ProviderVisibility>();
  for (const r of runs) {
    const v = map.get(r.provider) ?? {
      provider: r.provider,
      model: r.model,
      answered: 0,
      mentioned: 0,
      failed: 0,
      pending: 0,
      visibility: null,
      costUsd: 0,
    };
    if (r.status === "success") {
      v.answered++;
      if (r.brandMentioned) v.mentioned++;
      v.model = r.model;
    } else if (r.status === "error") {
      v.failed++;
    } else {
      v.pending++;
    }
    v.costUsd += r.costUsd ?? 0;
    map.set(r.provider, v);
  }
  return [...map.values()]
    .map((v) => ({ ...v, visibility: v.answered ? v.mentioned / v.answered : null }))
    .sort((a, b) => a.provider.localeCompare(b.provider));
}

export function isActive(runs: Pick<Run, "status">[]): boolean {
  return runs.some((r) => r.status === "pending" || r.status === "running");
}
