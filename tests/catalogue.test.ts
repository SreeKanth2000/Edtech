import { describe, expect, it } from "vitest";
import { SUBJECTS } from "@/components/marketing/subjects-data";
import { CATALOGUE } from "@/lib/content/catalogue";
import { loadContent } from "@/lib/content/load";

describe("public catalogue", () => {
  const content = loadContent();

  it("lists every qualification in content/syllabus, in position order", () => {
    const expected = content.syllabi
      .map((s) => s.qualification)
      .sort((a, b) => a.position - b.position)
      .map((q) => q.id);
    expect(CATALOGUE.map((q) => q.id)).toEqual(expected);
    expect(expected).toEqual(["cie-igcse-0455", "cie-al-9708", "ib-dp-econ"]);
  });

  it("gives every qualification a summary for the public site", () => {
    for (const q of CATALOGUE) expect(q.summary.length, q.id).toBeGreaterThan(20);
  });

  it("shows one subject row (and planet) per qualification, each with its own colour", () => {
    expect(SUBJECTS.map((s) => s.slug)).toEqual(CATALOGUE.map((q) => q.id));
    expect(new Set(SUBJECTS.map((s) => s.color)).size).toBe(SUBJECTS.length);
  });
});
