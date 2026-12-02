import { describe, expect, it } from "vitest";
import { brandNames, competitorsMentioned, hostnameOf, mentionsAny } from "./mentions";

describe("mentionsAny", () => {
  it("matches whole words case-insensitively", () => {
    expect(mentionsAny("Try fathom analytics today", ["Fathom"])).toBe(true);
    expect(mentionsAny("FATHOM is great", ["Fathom"])).toBe(true);
  });

  it("matches next to punctuation and possessives", () => {
    expect(mentionsAny("Fathom's pricing", ["Fathom"])).toBe(true);
    expect(mentionsAny("(Fathom)", ["Fathom"])).toBe(true);
    expect(mentionsAny("**Fathom Analytics**", ["Fathom Analytics"])).toBe(true);
  });

  it("does not match inside longer words", () => {
    expect(mentionsAny("Fathoms deep", ["Fathom"])).toBe(false);
    expect(mentionsAny("unfathomable", ["Fathom"])).toBe(false);
  });

  it("treats regex characters literally", () => {
    expect(mentionsAny("see usefathom.com", ["usefathom.com"])).toBe(true);
    expect(mentionsAny("see usefathomXcom", ["usefathom.com"])).toBe(false);
  });

  it("ignores empty names", () => {
    expect(mentionsAny("anything", ["", "  "])).toBe(false);
  });
});

describe("helpers", () => {
  it("extracts the hostname without www", () => {
    expect(hostnameOf("https://www.usefathom.com/pricing")).toBe("usefathom.com");
    expect(hostnameOf("not a url")).toBeNull();
  });

  it("builds brand names from brand, aliases and domain", () => {
    expect(
      brandNames({ brand: "Fathom", aliases: ["Fathom Analytics"], website: "https://usefathom.com" }),
    ).toEqual(["Fathom", "Fathom Analytics", "usefathom.com"]);
  });

  it("lists competitors mentioned", () => {
    expect(competitorsMentioned("Plausible and Matomo are options", ["Plausible", "Matomo", "Umami"])).toEqual([
      "Plausible",
      "Matomo",
    ]);
  });
});
