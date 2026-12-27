import { describe, expect, it } from "vitest";
import { itemProblem, seeded, type Item } from "@/lib/arena/content";
import { judge } from "@/lib/arena/judge";
import { breakEven, depreciation, exchange, percent, ratio } from "@/components/arena/games/sums";

/*
 * The generated-sum games make every question from a seeded random. For many seeds, each
 * question must be a valid item, its own answer must be judged right, and multiple-choice
 * options must be four different values.
 */
const GENERATORS: [string, (rnd: () => number, n: number) => Item][] = [
  ["break-even", breakEven],
  ["ratios", ratio],
  ["depreciation", depreciation],
  ["percentages (economics)", percent("economics")],
  ["percentages (accounting)", percent("accounting")],
  ["exchange rates", exchange],
];

const rightAnswer = (i: Item) => (i.type === "mcq" ? i.options[i.answer] : i.type === "numeric" ? String(i.answer) : "");

describe("generated sums", () => {
  for (const [name, make] of GENERATORS) {
    it(`${name}: valid questions whose own answer is right`, () => {
      for (let seed = 1; seed <= 150; seed++) {
        const rnd = seeded(seed);
        for (let n = 0; n < 6; n++) {
          const item = make(rnd, n);
          expect(itemProblem(item), `${name} seed ${seed} q ${n}: ${JSON.stringify(item)}`).toBeNull();
          expect(judge(item, rightAnswer(item)).correct, `${name} seed ${seed} q ${n}`).toBe(true);
          if (item.type === "mcq") {
            expect(new Set(item.options).size).toBe(4);
            expect(item.answer).toBeGreaterThanOrEqual(0);
          }
          if (item.type === "numeric") expect(Number.isFinite(item.answer)).toBe(true);
        }
      }
    });
  }

  it("the same seed makes the same questions (both players see one round)", () => {
    expect(breakEven(seeded(42), 0).id).toBe(breakEven(seeded(42), 0).id);
  });
});
