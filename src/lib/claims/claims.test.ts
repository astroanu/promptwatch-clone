import { describe, expect, it } from "vitest";
import { conflictingTopics, normalizeTopicKey, oppositeTopics, reconcileGroups } from "./grouping";
import { spanInAnswer } from "./spans";

describe("spanInAnswer", () => {
  const answer = "Fathom’s plans start at **$15/month** — billed\nmonthly.";

  it("matches across markdown, quotes, dashes, case and whitespace", () => {
    expect(spanInAnswer("plans start at $15/month - billed monthly", answer)).toBe(true);
    expect(spanInAnswer("Fathom's plans", answer)).toBe(true);
  });

  it("rejects spans not in the answer", () => {
    expect(spanInAnswer("plans start at $14/month", answer)).toBe(false);
    expect(spanInAnswer("   ", answer)).toBe(false);
  });
});

describe("reconcileGroups", () => {
  const claims = [
    { id: 1, claim: "Fathom costs $15/month.", category: "pricing" as const },
    { id: 2, claim: "Fathom starts at $15 per month.", category: "pricing" as const },
    { id: 3, claim: "Fathom has no free plan.", category: "free_trial" as const },
    { id: 4, claim: "Fathom has a free plan.", category: "free_trial" as const },
  ];

  it("drops unknown and duplicate ids and adds forgotten claims as their own group", () => {
    const groups = reconcileGroups(claims, {
      groups: [
        { canonical: "Fathom costs $15/month.", category: "pricing", topicKey: "Entry plan price", polarity: "affirms", claimIds: [1, 2, 99] },
        { canonical: "Dup", category: "pricing", topicKey: "x", polarity: "affirms", claimIds: [2] },
        { canonical: "Fathom has no free plan.", category: "free_trial", topicKey: "free_plan_availability", polarity: "denies", claimIds: [3] },
      ],
    });
    expect(groups.map((g) => [g.topicKey, g.claimIds])).toEqual([
      ["entry_plan_price", [1, 2]],
      ["free_plan_availability", [3]],
      ["fathom_has_a_free_plan", [4]],
    ]);
  });

  it("covers every claim exactly once", () => {
    const groups = reconcileGroups(claims, { groups: [] });
    expect(groups.flatMap((g) => g.claimIds).sort()).toEqual([1, 2, 3, 4]);
  });
});

describe("topics", () => {
  it("normalizes topic keys", () => {
    expect(normalizeTopicKey(" Free Plan / availability ")).toBe("free_plan_availability");
  });

  it("finds topics answered by more than one group", () => {
    expect(
      conflictingTopics([{ topicKey: "trial_length" }, { topicKey: "trial_length" }, { topicKey: "api" }]),
    ).toEqual(new Map([["trial_length", 2]]));
  });

  it("finds topics with both polarities", () => {
    expect(
      oppositeTopics([
        { topicKey: "free_plan", polarity: "affirms" },
        { topicKey: "free_plan", polarity: "denies" },
        { topicKey: "trial_length", polarity: "affirms" },
      ]),
    ).toEqual(new Set(["free_plan"]));
  });
});
