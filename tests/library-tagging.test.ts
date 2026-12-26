import { describe, expect, it } from "vitest";
import { bookTitleFor, chapterFor, coversWholeCourse, lessonFor } from "@/lib/resources/tagging";
import { sourceLine, sourcesForViewer } from "@/lib/resources/source-view";
import type { AiSource } from "@/db/schema";

/* Sorting Library files into chapters, lessons and textbooks from their names and folders. */

const ib = [
  { id: "c1", position: 1, title: "Unit 1: Introduction to economics" },
  { id: "c2", position: 2, title: "Unit 2: Microeconomics" },
  { id: "c3", position: 3, title: "Unit 3: Macroeconomics" },
  { id: "c4", position: 4, title: "Unit 4: The global economy" },
];
const at = (title: string, unit: string | null = null, path: string | null = null) => chapterFor("ib-economics", ib, { title, unit, path })?.id ?? null;

describe("chapter from a file's name", () => {
  it("follows the file's unit tag, then a 'Unit N' in its title", () => {
    expect(at("Some worksheet", "Macroeconomics")).toBe("c3");
    expect(at("Unit 4 review questions")).toBe("c4");
  });
  it("reads the topic words, including from the folder path", () => {
    expect(at("Price elasticity of demand worksheet")).toBe("c2");
    expect(at("Worksheet 3", null, "Economics/HL/Exchange rates")).toBe("c4");
    expect(at("Opportunity cost and the PPC")).toBe("c1");
  });
  it("counts a longer phrase once: 'aggregate demand and supply' is macro, not micro 'demand' and 'supply'", () => {
    expect(at("Aggregate demand and supply review sheet")).toBe("c3");
  });
  it("leaves it untagged when nothing matches or two chapters tie (better none than wrong)", () => {
    expect(at("Toolkit item 7")).toBeNull();
    expect(at("Inflation and exchange rates")).toBeNull();
  });
  it("only knows courses it has a theme map for", () => {
    expect(chapterFor("unknown-course", ib, { title: "Inflation", unit: null })).toBeNull();
  });
});

describe("lessons, textbooks and whole-course files", () => {
  it("picks the longest lesson title the file's name contains", () => {
    const lessons = [{ id: "l1", title: "Elasticity" }, { id: "l2", title: "Price elasticity of demand" }, { id: "l3", title: "Tax" }];
    expect(lessonFor(lessons, { title: "Price elasticity of demand - practice" })?.id).toBe("l2");
    expect(lessonFor(lessons, { title: "Tax incidence" })).toBeNull(); // too-short titles are ignored
  });
  it("names whole books as textbooks; papers and loose pages are not books", () => {
    expect(bookTitleFor({ category: "textbook", title: "Economics Course Companion", pagesTotal: 600, paperKind: null })).toBe("Economics Course Companion");
    expect(bookTitleFor({ category: "study_guide", title: "IB Study Guide", pagesTotal: 120, paperKind: null })).toBe("IB Study Guide");
    expect(bookTitleFor({ category: "study_guide", title: "Short guide", pagesTotal: 12, paperKind: null })).toBeNull();
    expect(bookTitleFor({ category: "textbook", title: "Coursebook page 41", pagesTotal: 1, paperKind: null })).toBeNull();
    expect(bookTitleFor({ category: "textbook", title: "Paper 1", pagesTotal: 300, paperKind: "qp" })).toBeNull();
  });
  it("papers, mark schemes and books cover the whole course, so they need no chapter", () => {
    expect(coversWholeCourse({ category: "notes", paperKind: "ms", bookTitle: null })).toBe(true);
    expect(coversWholeCourse({ category: "notes", paperKind: null, bookTitle: "Companion" })).toBe(true);
    expect(coversWholeCourse({ category: "notes", paperKind: null, bookTitle: null })).toBe(false);
  });
});

describe("AI sources as teachers and students see them", () => {
  const lib: AiSource = { resourceId: "r1", title: "Companion", page: 41, pageLabel: "page 41", quote: "exact book wording", scope: "library", chapter: "Unit 2: Microeconomics" };
  const own: AiSource = { ...lib, resourceId: "r2", title: "My notes", scope: "private", quote: "my own words" };
  it("Library sources are named but never quoted; a teacher's own file keeps its quote; admins see all", () => {
    expect(sourcesForViewer([lib, own]).map((s) => s.quote)).toEqual(["", "my own words"]);
    expect(sourcesForViewer([lib], true)[0].quote).toBe("exact book wording");
    expect(sourcesForViewer(null)).toEqual([]);
    expect(sourceLine(lib)).toBe("Companion · Unit 2: Microeconomics · page 41");
  });
});
