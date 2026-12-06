import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadContent } from "@/lib/content/load";
import { questionSchema, reviewStateOf } from "@/lib/content/schema";

const ROOT = join(process.cwd(), "content");

describe("content/ files", () => {
  it("all load and pass the cross-file checks", () => {
    const c = loadContent(ROOT);
    expect(c.syllabi.map((s) => s.qualification.id).sort()).toEqual(["cie-al-9708", "cie-igcse-0455", "ib-dp-econ"]);
    expect(c.questions.length).toBeGreaterThan(0);
    expect(c.diagrams.length).toBeGreaterThan(0);
  });

  it("offers only the subjects in the requirements document (Economics)", () => {
    const c = loadContent(ROOT);
    expect(new Set(c.syllabi.map((s) => s.subject.id))).toEqual(new Set(["economics"]));
  });

  it("keeps every sample item a draft until a reviewer signs it off", () => {
    const c = loadContent(ROOT);
    for (const item of [...c.questions, ...c.diagrams]) expect(reviewStateOf(item)).toBe("draft");
  });

  it("has the right answer for the plan's worked PED example", () => {
    const q = loadContent(ROOT).questions.find((x) => x.id === "econ-ped-001")!;
    const pctQ = ((425 - 500) / 500) * 100;
    const pctP = ((220 - 200) / 200) * 100;
    expect(String(pctQ / pctP)).toBe(q.answer);
  });
});

describe("content format", () => {
  const base = {
    id: "x-001",
    boards: ["ib-dp-econ"],
    outcome: "opportunity-cost",
    type: "mcq",
    stem: "?",
    options: [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
    ],
    answer: "a",
    marks: 1,
  };

  it("accepts a well-formed multiple-choice question", () => {
    expect(questionSchema.safeParse(base).success).toBe(true);
  });
  it("rejects an mcq whose answer is not one of its options", () => {
    expect(questionSchema.safeParse({ ...base, answer: "z" }).success).toBe(false);
  });
  it("rejects ids that are not lowercase-with-dashes", () => {
    expect(questionSchema.safeParse({ ...base, id: "Bad Id" }).success).toBe(false);
  });
  it("treats a filled reviewed_by as approved", () => {
    expect(reviewStateOf({ reviewed_by: "teacher@school" })).toBe("approved");
    expect(reviewStateOf({ reviewed_by: null })).toBe("draft");
  });
});

describe("cross-file checks", () => {
  let dir = "";
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

  const copy = () => {
    dir = mkdtempSync(join(tmpdir(), "content-"));
    cpSync(ROOT, dir, { recursive: true });
    return dir;
  };

  it("reports a question that points at an unknown qualification", () => {
    const d = copy();
    const file = join(d, "questions", "economics.json");
    const qs = JSON.parse(readFileSync(file, "utf8"));
    qs[0].boards = ["edexcel-a-level-econ"];
    writeFileSync(file, JSON.stringify(qs));
    expect(() => loadContent(d)).toThrow(/unknown qualification "edexcel-a-level-econ"/);
  });

  it("reports a question that points at an unknown concept", () => {
    const d = copy();
    const file = join(d, "questions", "economics.json");
    const qs = JSON.parse(readFileSync(file, "utf8"));
    qs[0].outcome = "not-a-concept";
    writeFileSync(file, JSON.stringify(qs));
    expect(() => loadContent(d)).toThrow(/unknown concept "not-a-concept"/);
  });
});
