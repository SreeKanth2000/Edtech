import { describe, expect, it } from "vitest";
import { featuredGames } from "@/lib/arena/featured";
import { gameById } from "@/lib/arena/games";

/* The hub shows three games per subject: weak topic first, then the student's favourites, then popular. */

describe("featured games on the hub", () => {
  it("always gives three different playable games for each subject", () => {
    for (const s of ["economics", "business", "accounting"] as const) {
      const f = featuredGames(s, { mine: {}, everyone: {} });
      expect(f).toHaveLength(3);
      expect(new Set(f.map((x) => x.gameId)).size).toBe(3);
      for (const x of f) expect(gameById.get(x.gameId)!.subjects).toContain(s);
    }
  });

  it("puts a question game for the weak topic first, then the student's most played", () => {
    const f = featuredGames("economics", { mine: { "tug-of-war": 9, survival: 4, "market-mayor": 7 }, everyone: { "speed-round": 99 }, weak: { topic: "eco-elasticity", title: "Elasticity" } });
    expect(f[0]).toMatchObject({ reason: "weak", topic: "eco-elasticity", topicTitle: "Elasticity" });
    expect(gameById.get(f[0].gameId)!.accepts.length).toBeGreaterThan(0);
    expect(f.slice(1).every((x) => x.reason === "yours")).toBe(true);
  });

  it("adds the most played game, then games made for that subject, never a boss level", () => {
    const f = featuredGames("business", { mine: {}, everyone: { "memory-flip": 50, "speed-round": 10 } });
    expect(f[0]).toMatchObject({ gameId: "memory-flip", reason: "popular" });
    expect(f.slice(1).every((x) => x.reason === "subject" && gameById.get(x.gameId)!.subjects.length < 3)).toBe(true);
    const rows = (["economics", "business", "accounting"] as const).map((s) => featuredGames(s, { mine: {}, everyone: {} }).map((x) => x.gameId).join());
    expect(new Set(rows).size).toBe(3);
    expect(rows.join()).not.toMatch(/boss-battle/);
  });
});
