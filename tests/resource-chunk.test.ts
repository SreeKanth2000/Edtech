import { describe, expect, it } from "vitest";
import { chunkPage, cleanPageText } from "@/lib/resources/chunk";

describe("cleanPageText", () => {
  it("removes NUL and control characters, rejoins hyphenated words, collapses space", () => {
    const text = cleanPageText("Opportunity\u0000 cost   is the next best alter-\nnative.\r\n\r\n\r\n\r\nNext   para");
    expect(text).not.toMatch(/\u0000/);
    expect(text).toContain("alternative.");
    expect(text).toContain("Opportunity cost is");
    expect(text).toContain("\n\nNext para");
    expect(text).not.toMatch(/\n{3,}/);
  });

  it("returns an empty string for blank pages", () => {
    expect(cleanPageText(" \n\t \u0000 ")).toBe("");
  });
});

describe("chunkPage", () => {
  const sentence = (i: number) => `Sentence number ${i} explains a point about supply and demand in some detail.`;

  it("keeps short pages as one chunk and drops empty ones", () => {
    expect(chunkPage("Short page.")).toEqual(["Short page."]);
    expect(chunkPage("   ")).toEqual([]);
  });

  it("splits long pages into chunks near the target size with overlap", () => {
    const text = Array.from({ length: 80 }, (_, i) => sentence(i)).join(" ");
    const chunks = chunkPage(text, 500, 80);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(500 + 80 + 2);
    // Every sentence survives somewhere, and consecutive chunks share text.
    for (let i = 0; i < 80; i++) expect(chunks.some((c) => c.includes(sentence(i)))).toBe(true);
    const lastWords = chunks[0].split(" ").slice(-3).join(" ");
    expect(chunks[1].startsWith(lastWords) || chunks[1].includes(lastWords)).toBe(true);
  });

  it("cuts text with no sentence breaks at spaces", () => {
    const text = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkPage(text, 300, 0);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(300);
    expect(chunks.join(" ").split(" ").length).toBe(400);
  });
});
