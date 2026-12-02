import { describe, expect, it } from "vitest";
import { Bm25Index, normalizeNumbers, tokenize } from "./retrieve";
import { accuracyScore, overallOutcome, pagesNeedingUpdate, readAgainstMark, sourceVerdict, type SourceResult } from "./verdicts";

describe("retrieval", () => {
  it("normalizes numbers", () => {
    expect(normalizeNumbers("200K pageviews, 200,000 views, 1.5 million, 25M")).toBe(
      "200000 pageviews, 200000 views, 1500000, 25000000",
    );
  });

  it("stems to 5 letters and drops stop words and excluded names", () => {
    expect(tokenize("Fathom is a Canadian company", new Set(["fathom"]))).toEqual(["canad", "compa"]);
    expect(tokenize("Cookie-free analytics, no cookies")).toEqual(["cooki", "free", "analy", "cooki"]);
  });

  it("ranks the sentence that states the fact first", () => {
    const idx = new Bm25Index(
      [
        { id: 1, text: "We are based in Canada." },
        { id: 2, text: "$25/month Up to 200,000 monthly pageviews" },
        { id: 3, text: "$15/month Up to 100,000 monthly pageviews" },
        { id: 4, text: "Start your free trial today." },
      ],
      new Set(["fathom"]),
    );
    expect(idx.search("Fathom is a Canadian company.", 5).map((r) => r.id)).toEqual([1]);
    expect(idx.search("Fathom costs $25/month for 200K pageviews.", 5)[0].id).toBe(2);
    expect(idx.search("anything", 5, (id) => id !== 1)).toEqual([]);
  });
});

const src = (kind: SourceResult["kind"], ...stances: ("supports" | "contradicts" | "related")[]): SourceResult => {
  const labels = stances.map((stance) => ({ stance, lean: "neutral" as const }));
  return { kind, verdict: sourceVerdict(labels), labels };
};

describe("sourceVerdict", () => {
  it("maps stances to a verdict", () => {
    expect(sourceVerdict([{ stance: "supports" }, { stance: "related" }])).toBe("supports");
    expect(sourceVerdict([{ stance: "contradicts" }])).toBe("contradicts");
    expect(sourceVerdict([{ stance: "supports" }, { stance: "contradicts" }])).toBe("mixed");
    expect(sourceVerdict([{ stance: "related" }])).toBe("nothing_relevant");
    expect(sourceVerdict([])).toBe("nothing_relevant");
  });
});

describe("overallOutcome", () => {
  it("confirms when a brand page supports and none contradicts, whatever third parties say", () => {
    expect(overallOutcome([src("brand", "supports"), src("third_party", "contradicts")])).toEqual({
      outcome: "confirmed",
      lean: null,
    });
  });

  it("is conflicting when any brand page contradicts", () => {
    expect(overallOutcome([src("brand", "supports"), src("brand", "contradicts")]).outcome).toBe("conflicting");
    expect(overallOutcome([src("brand", "contradicts"), src("third_party", "supports")]).outcome).toBe("conflicting");
  });

  it("is inconclusive without a brand statement; third parties set the lean", () => {
    expect(overallOutcome([src("third_party", "supports")])).toEqual({ outcome: "inconclusive", lean: "leans_confirmed" });
    expect(overallOutcome([src("third_party", "contradicts")])).toEqual({ outcome: "inconclusive", lean: "leans_conflicting" });
    expect(overallOutcome([src("third_party", "supports"), src("third_party", "contradicts")])).toEqual({
      outcome: "inconclusive",
      lean: null,
    });
    expect(overallOutcome([])).toEqual({ outcome: "inconclusive", lean: null });
  });

  it("uses hints from related brand sentences for the lean", () => {
    const hint: SourceResult = { kind: "brand", verdict: "nothing_relevant", labels: [{ stance: "related", lean: "toward_contradiction" }] };
    expect(overallOutcome([hint])).toEqual({ outcome: "inconclusive", lean: "leans_conflicting" });
  });
});

describe("pagesNeedingUpdate", () => {
  const page = (pageId: number, kind: SourceResult["kind"], ...st: ("supports" | "contradicts" | "related")[]) => ({
    ...src(kind, ...st),
    pageId,
  });

  it("flags nothing when the brand site agrees with itself", () => {
    expect(pagesNeedingUpdate([page(1, "brand", "supports"), page(2, "third_party", "contradicts")])).toEqual([]);
    expect(pagesNeedingUpdate([page(1, "brand", "contradicts")])).toEqual([]);
  });

  it("without a mark, flags the minority side when brand pages disagree", () => {
    expect(
      pagesNeedingUpdate([page(1, "brand", "supports"), page(2, "brand", "supports"), page(3, "brand", "contradicts")]),
    ).toEqual([3]);
    expect(pagesNeedingUpdate([page(1, "brand", "supports"), page(3, "brand", "contradicts")])).toEqual([1, 3]);
  });

  it("always flags a brand page that contradicts itself", () => {
    expect(pagesNeedingUpdate([page(4, "brand", "supports", "contradicts")])).toEqual([4]);
  });

  it("follows the user's mark", () => {
    const sources = [page(1, "brand", "supports"), page(2, "brand", "supports"), page(3, "brand", "contradicts")];
    expect(pagesNeedingUpdate(sources, "accurate")).toEqual([3]);
    expect(pagesNeedingUpdate(sources, "inaccurate")).toEqual([1, 2]);
    expect(pagesNeedingUpdate([page(5, "third_party", "supports")], "inaccurate")).toEqual([]);
  });
});

describe("readAgainstMark", () => {
  it("compares the outcome with the mark", () => {
    expect(readAgainstMark("confirmed", null)).toBeNull();
    expect(readAgainstMark("confirmed", "accurate")).toMatch(/confirms it, as you marked/);
    expect(readAgainstMark("conflicting", "inaccurate")).toMatch(/contradicts it, as you marked/);
    expect(readAgainstMark("conflicting", "accurate")).toMatch(/contradicts your mark/);
    expect(readAgainstMark("confirmed", "inaccurate")).toMatch(/marked inaccurate/);
    expect(readAgainstMark("inconclusive", "accurate")).toMatch(/doesn't settle/);
  });
});

describe("accuracyScore", () => {
  it("is confirmed mentions over all checked mentions", () => {
    expect(
      accuracyScore([
        { mentionCount: 3, outcome: "confirmed" },
        { mentionCount: 1, outcome: "conflicting" },
        { mentionCount: 2, outcome: "inconclusive" },
        { mentionCount: 5, outcome: null },
      ]),
    ).toEqual({ score: 0.5, confirmed: 3, conflicting: 1, inconclusive: 2, total: 6 });
    expect(accuracyScore([]).score).toBeNull();
  });
});
