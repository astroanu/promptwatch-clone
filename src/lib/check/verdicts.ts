/**
 * Verdict rules. The judge only labels sentences; every verdict below is computed in code
 * from those labels, so outcomes are deterministic and explainable.
 */

export type Stance = "supports" | "contradicts" | "related";
export type Lean = "toward_support" | "toward_contradiction" | "neutral";
export type SourceVerdict = "supports" | "contradicts" | "mixed" | "nothing_relevant";
export type Outcome = "confirmed" | "conflicting" | "inconclusive";
export type OutcomeLean = "leans_confirmed" | "leans_conflicting" | null;

export interface EvidenceLabel {
  stance: Stance;
  /** For "related": does it hint one way without stating the fact? */
  lean: Lean;
}

/** Per source (page): Supports, Contradicts, Mixed, or Nothing relevant. */
export function sourceVerdict(labels: Pick<EvidenceLabel, "stance">[]): SourceVerdict {
  const s = labels.some((l) => l.stance === "supports");
  const c = labels.some((l) => l.stance === "contradicts");
  if (s && c) return "mixed";
  if (s) return "supports";
  if (c) return "contradicts";
  return "nothing_relevant";
}

export interface SourceResult {
  kind: "brand" | "third_party";
  verdict: SourceVerdict;
  labels: EvidenceLabel[];
}

/**
 * Overall outcome. The brand's own site is the authority on facts about the brand:
 * - Confirmed: some brand page supports the claim and none contradicts it.
 * - Conflicting: some brand page contradicts the claim (with or without others supporting it).
 * - Inconclusive: no brand page states it either way. Third-party pages alone never confirm
 *   or refute; they (and brand pages that only hint) set the lean instead.
 */
export function overallOutcome(sources: SourceResult[]): { outcome: Outcome; lean: OutcomeLean } {
  const brand = sources.filter((s) => s.kind === "brand");
  const brandSupports = brand.some((s) => s.verdict === "supports" || s.verdict === "mixed");
  const brandContradicts = brand.some((s) => s.verdict === "contradicts" || s.verdict === "mixed");

  if (brandContradicts) return { outcome: "conflicting", lean: null };
  if (brandSupports) return { outcome: "confirmed", lean: null };

  // Inconclusive: weigh hints. Third-party statements and brand "related" hints both count.
  let toward = 0;
  let against = 0;
  for (const s of sources) {
    for (const l of s.labels) {
      if (l.stance === "supports") toward++;
      else if (l.stance === "contradicts") against++;
      else if (l.lean === "toward_support") toward++;
      else if (l.lean === "toward_contradiction") against++;
    }
  }
  const lean: OutcomeLean =
    toward > 0 && against === 0 ? "leans_confirmed" : against > 0 && toward === 0 ? "leans_conflicting" : null;
  return { outcome: "inconclusive", lean };
}

export type UserMark = "accurate" | "inaccurate";

/**
 * "Needs update": brand pages that state something wrong about the claim.
 * - Marked Accurate: brand pages that contradict it are wrong.
 * - Marked Inaccurate: brand pages that support it are wrong.
 * - No mark: only when the brand site disagrees with itself. Code can't know which side is
 *   right, so the minority side is flagged (both sides on a tie). A Mixed page contradicts
 *   itself and is always flagged.
 * Returns the ids of the flagged brand pages.
 */
export function pagesNeedingUpdate(sources: (SourceResult & { pageId: number })[], mark: UserMark | null = null): number[] {
  const brand = sources.filter((s) => s.kind === "brand");
  const ids = (pred: (v: SourceVerdict) => boolean) => brand.filter((s) => pred(s.verdict)).map((s) => s.pageId);
  const supporting = ids((v) => v === "supports");
  const contradicting = ids((v) => v === "contradicts");
  const mixed = ids((v) => v === "mixed");

  if (mark === "accurate") return [...contradicting, ...mixed];
  if (mark === "inaccurate") return [...supporting, ...mixed];

  const disagree = mixed.length > 0 || (supporting.length > 0 && contradicting.length > 0);
  if (!disagree) return [];
  const minority =
    supporting.length === contradicting.length
      ? [...supporting, ...contradicting]
      : supporting.length < contradicting.length
        ? supporting
        : contradicting;
  return [...minority, ...mixed];
}

/** How the evidence relates to the user's own Accurate/Inaccurate mark. */
export function readAgainstMark(outcome: Outcome | null, mark: UserMark | null): string | null {
  if (!mark || !outcome) return null;
  if (outcome === "inconclusive") return "The brand site doesn't settle it either way.";
  const agrees = (mark === "accurate") === (outcome === "confirmed");
  if (agrees) return mark === "accurate" ? "The brand site confirms it, as you marked." : "The brand site contradicts it, as you marked.";
  return mark === "accurate"
    ? "The brand site contradicts your mark: its contradicting pages need an update."
    : "The brand site states a claim you marked inaccurate: those pages need an update.";
}

/**
 * Accuracy score: share of claim mentions that are confirmed.
 * A mention is one answer making one claim (a group's mentionCount).
 * Unchecked groups (check failed) are left out of both sides.
 */
export function accuracyScore(groups: { mentionCount: number; outcome: Outcome | null }[]): {
  score: number | null;
  confirmed: number;
  conflicting: number;
  inconclusive: number;
  total: number;
} {
  const sum = (o: Outcome) => groups.filter((g) => g.outcome === o).reduce((s, g) => s + g.mentionCount, 0);
  const confirmed = sum("confirmed");
  const conflicting = sum("conflicting");
  const inconclusive = sum("inconclusive");
  const total = confirmed + conflicting + inconclusive;
  return { score: total ? confirmed / total : null, confirmed, conflicting, inconclusive, total };
}
