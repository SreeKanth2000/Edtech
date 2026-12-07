import { describe, expect, it } from "vitest";
import { difficultySplit, plainText, quoteIsInText } from "@/lib/teaching/lesson-text";

const lesson =
  "Price elasticity of demand (PED) measures how responsive quantity demanded is to a change in price. When PED is greater than 1, demand is price elastic.";

describe("quoteIsInText (the grounding check)", () => {
  it("accepts a verbatim quote, ignoring case, punctuation and spacing", () => {
    expect(quoteIsInText("measures how responsive quantity demanded is", lesson)).toBe(true);
    expect(quoteIsInText("WHEN PED is greater than 1,   demand is price-elastic", lesson)).toBe(true);
  });

  it("rejects text that isn't in the lesson", () => {
    expect(quoteIsInText("PED is negative for normal goods", lesson)).toBe(false);
  });

  it("rejects quotes too short to prove anything", () => {
    expect(quoteIsInText("PED", lesson)).toBe(false);
  });
});

describe("difficultySplit", () => {
  it("splits by percentage and always adds up to the count", () => {
    expect(difficultySplit(10, { easy: 40, medium: 40, hard: 20 })).toEqual({ easy: 4, medium: 4, hard: 2 });
    for (const n of [1, 3, 7, 13, 30]) {
      const s = difficultySplit(n, { easy: 33, medium: 33, hard: 34 });
      expect(s.easy + s.medium + s.hard).toBe(n);
    }
  });
});

describe("plainText", () => {
  it("strips tags and entities from lesson HTML", () => {
    const text = plainText("<p>Supply &amp; demand</p><script>x()</script><p>Equilibrium</p>");
    expect(text).toContain("Supply & demand");
    expect(text).toContain("Equilibrium");
    expect(text).not.toMatch(/<|x\(\)/);
    expect(plainText(null)).toBe("");
  });
});
