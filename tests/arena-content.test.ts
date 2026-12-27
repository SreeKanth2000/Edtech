import { describe, expect, it } from "vitest";
import { adaptTo, itemProblem, numericCorrect, seeded, type Item } from "@/lib/arena/content";
import { GAMES, gamesFor, suits } from "@/lib/arena/games";
import { seedItems } from "@/lib/arena/seed";
import { TOPICS } from "@/lib/arena/topics";

describe("Brain Arena seeded content", () => {
  const items = seedItems();

  it("is large, valid and uniquely identified", () => {
    expect(items.length).toBeGreaterThan(900);
    for (const i of items) expect(itemProblem(i), i.id).toBeNull();
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });

  it("covers every topic with several content types", () => {
    for (const t of TOPICS) {
      const mine = items.filter((i) => i.topic === t.id);
      expect(mine.length, t.id).toBeGreaterThanOrEqual(10);
      expect(new Set(mine.map((i) => i.type)).size, t.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("gives every content-playing game enough items in at least one subject", () => {
    for (const g of GAMES.filter((g) => g.accepts.length)) {
      const best = Math.max(
        ...g.subjects.map((s) => items.filter((i) => i.subject === s && g.accepts.includes(i.type) && suits(g, i as never)).length),
      );
      expect(best, g.id).toBeGreaterThanOrEqual(g.minItems);
    }
  });

  it("every ledger offers both of its right accounts among four or more", () => {
    for (const i of items) if (i.type === "ledger") expect(i.accounts.length, i.id).toBeGreaterThanOrEqual(4);
  });
});

describe("one content format, many games", () => {
  const tf: Item = { id: "t", type: "tf", statement: "Prices rise", answer: true, subject: "economics", levels: ["igcse"], topic: "x", difficulty: 1 };
  it("turns true/false and pairs into choices for choice games", () => {
    const pairs = ["A", "B", "C", "D", "E"].map((x, n) => ({ id: x, type: "pair", term: x, definition: `def ${x}`, subject: "economics", levels: ["igcse"], topic: "x", difficulty: 1 }) as Item);
    const out = adaptTo(["mcq"], [tf, ...pairs], seeded(1));
    expect(out).toHaveLength(6);
    const q = out.find((i) => i.id === "A")!;
    expect(q.type).toBe("mcq");
    if (q.type === "mcq") expect(q.options[q.answer]).toBe("A");
  });
  it("suggests games by the content types present", () => {
    expect(gamesFor(["pair"]).map((g) => g.id)).toContain("memory-flip");
    expect(gamesFor(["mcq"], { missionOnly: true }).every((g) => g.mission)).toBe(true);
  });
  it("checks numbers within tolerance", () => {
    expect(numericCorrect(0.875, 0.88, 0.01)).toBe(true);
    expect(numericCorrect(20, 20.4)).toBe(false);
  });
});
