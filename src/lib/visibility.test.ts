import { describe, expect, it } from "vitest";
import { isActive, visibilityByProvider } from "./visibility";

const run = (provider: string, status: "pending" | "running" | "success" | "error", brandMentioned: boolean | null, costUsd = 0.01) => ({
  provider,
  model: `${provider}-model`,
  status,
  brandMentioned,
  costUsd,
});

describe("visibilityByProvider", () => {
  it("computes share of successful answers that mention the brand", () => {
    const result = visibilityByProvider([
      run("anthropic", "success", true),
      run("anthropic", "success", false),
      run("anthropic", "error", null),
      run("perplexity", "success", true),
    ]);
    expect(result).toEqual([
      expect.objectContaining({ provider: "anthropic", answered: 2, mentioned: 1, failed: 1, visibility: 0.5 }),
      expect.objectContaining({ provider: "perplexity", answered: 1, mentioned: 1, visibility: 1 }),
    ]);
  });

  it("returns null visibility when nothing answered", () => {
    const [v] = visibilityByProvider([run("anthropic", "error", null), run("anthropic", "pending", null)]);
    expect(v.visibility).toBeNull();
    expect(v.pending).toBe(1);
  });

  it("sums cost", () => {
    const [v] = visibilityByProvider([run("anthropic", "success", true, 0.02), run("anthropic", "success", true, 0.03)]);
    expect(v.costUsd).toBeCloseTo(0.05);
  });
});

describe("isActive", () => {
  it("is true while any run is pending or running", () => {
    expect(isActive([{ status: "success" }, { status: "running" }])).toBe(true);
    expect(isActive([{ status: "success" }, { status: "error" }])).toBe(false);
  });
});
