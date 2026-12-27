import { describe, expect, it, vi } from "vitest";
import {
  checkQuizQuestion,
  checkTestQuestion,
  cleanExamText,
  copiedFrom,
  hasFurniture,
  spreadAnswers,
  talksAboutSources,
} from "@/lib/quiz-check";
import { parseTableText, tableText } from "@/components/rich-text";

/*
 * Generated quizzes and tests are checked before a teacher sees them: no exam furniture, nothing
 * copied from the resources, four distinct options with one correct answer, a one-line reason that
 * matches it, marks on every part. Whatever fails is written again once (while the budget allows).
 */

const PASSAGE =
  "Price elasticity of demand measures the responsiveness of quantity demanded to a change in price. When demand is price elastic, a rise in price causes a proportionately larger fall in quantity demanded.";
const good = {
  prompt: "What does price elasticity of demand measure?",
  options: ["How quantity supplied responds to price", "How quantity demanded responds to price", "Total revenue of producers", "The size of consumer surplus"],
  correct: 1,
  explanation: "PED measures how much quantity demanded responds to a change in price.",
};

describe("quiz question checks", () => {
  it("passes a short, clear question in the standard format", () => {
    expect(checkQuizQuestion(good, [PASSAGE])).toEqual([]);
  });

  it("rejects exam instructions, paper codes and page furniture", () => {
    expect(hasFurniture("Answer all questions in the spaces provided.")).toBe(true);
    expect(hasFurniture("SPEC/3/ECONO/HP3/ENG/TZ0/XX")).toBe(true);
    expect(hasFurniture("This question continues on the following page")).toBe(true);
    expect(hasFurniture("What is inflation?")).toBe(false);
    expect(checkQuizQuestion({ ...good, prompt: "INSTRUCTIONS TO CANDIDATES Write your name. What does PED measure?" }).length).toBeGreaterThan(0);
  });

  it("rejects questions that lean on 'the passage' instead of standing alone", () => {
    expect(talksAboutSources("According to the passage, what is PED?")).toBe(true);
    expect(checkQuizQuestion({ ...good, prompt: "According to the guide, what does PED measure?" })).toContain("refers to the passages instead of standing on its own");
  });

  it("rejects text copied word for word from the resources", () => {
    expect(copiedFrom("When demand is price elastic, a rise in price causes a proportionately larger fall in quantity demanded?", [PASSAGE])).toBe(true);
    expect(checkQuizQuestion({ ...good, prompt: "When demand is price elastic, a rise in price causes a proportionately larger fall in what?" }, [PASSAGE])).toContain(
      "copies the resources word for word",
    );
  });

  it("needs exactly four distinct options and one valid correct answer", () => {
    expect(checkQuizQuestion({ ...good, options: good.options.slice(0, 3), correct: 1 })).toContain("doesn't have exactly four options");
    expect(checkQuizQuestion({ ...good, options: [good.options[0], good.options[0], good.options[2], good.options[3]] })).toContain("has two options that are the same");
    expect(checkQuizQuestion({ ...good, correct: 4 })).toContain("has no valid correct answer");
    expect(checkQuizQuestion({ ...good, options: [...good.options.slice(0, 3), "All of the above"] })).toContain("uses an 'all/none of the above' option");
  });

  it("catches a reason that points to a different option than the one marked correct", () => {
    expect(checkQuizQuestion({ ...good, correct: 0 })).toContain("the reason points to a different option than the one marked correct");
    expect(checkQuizQuestion({ ...good, explanation: "Line one.\nLine two." })).toContain("the reason isn't one line");
  });

  it("spreads correct answers over A–D and keeps each answer right", () => {
    const qs = spreadAnswers(Array.from({ length: 8 }, (_, i) => ({ ...good, prompt: `Q${i}` })));
    expect(qs.map((q) => q.correct)).toEqual([1, 0, 3, 2, 1, 0, 3, 2]);
    for (const q of qs) expect(q.options[q.correct]).toBe(good.options[1]);
  });
});

describe("written test checks", () => {
  const q = {
    context: "A café raises the price of coffee from $3 to $3.30 and sales fall.",
    table: { columns: ["Price ($)", "Cups sold per day"], rows: [["3.00", "200"], ["3.30", "170"]] },
    parts: [
      { prompt: "Define price elasticity of demand.", marks: 2, markScheme: "Responsiveness of quantity demanded (1) to a change in price (1)." },
      { prompt: "Calculate the PED for coffee using the table.", marks: 2, markScheme: "-15% / 10% = -1.5 (2)." },
    ],
  };
  it("passes context, a real table and lettered parts with marks and a mark scheme", () => {
    expect(checkTestQuestion(q)).toEqual([]);
  });
  it("rejects missing marks, missing mark schemes, ragged tables and furniture", () => {
    expect(checkTestQuestion({ ...q, parts: [{ ...q.parts[0], marks: 0 }] }).length).toBeGreaterThan(0);
    expect(checkTestQuestion({ ...q, parts: [{ ...q.parts[0], markScheme: "" }] }).length).toBeGreaterThan(0);
    expect(checkTestQuestion({ ...q, table: { columns: ["a", "b"], rows: [["1"]] } }).length).toBeGreaterThan(0);
    expect(checkTestQuestion({ ...q, context: "Answer all questions. Turn over." }).length).toBeGreaterThan(0);
  });
});

describe("cleaning past-paper text and tables", () => {
  it("drops instruction lines, codes and answer dots", () => {
    const raw = "INSTRUCTIONS TO CANDIDATES\nDefine inflation. ..........................\nM23/3/ECONO/HP3/ENG/TZ1/XX\nThis question continues on the following page";
    expect(cleanExamText(raw)).toBe("Define inflation.");
  });
  it("round-trips a data table through pipe text", () => {
    const table = { columns: ["Year", "CPI"], rows: [["2023", "104.2"], ["2024", "107.9"]] };
    expect(parseTableText(tableText(table))).toEqual(table);
  });
});

// ---------- the generator writes failed questions again, once ----------

const generate = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai")>()), generate: (o: unknown) => generate(o) }));
const { generateCourseTool } = await import("@/lib/ai-course");

const passages = [{ resourceId: "r", title: "PED notes", kind: "pdf", page: 1, pageLabel: "page 1", text: PASSAGE, scope: "library" as const }];
const src = [{ passage: 1, quote: "Price elasticity of demand measures the responsiveness" }];
const input = (mayRetry?: (n: number) => Promise<boolean>) => ({
  passages,
  ctx: { courseTitle: "IGCSE Economics", programme: "IGCSE" },
  opts: { topic: "PED", difficulty: "mixed", count: 2, level: "", minutes: 60, paper: null, totalMarks: null, optionCount: 4 },
  fresh: true,
  mayRetry,
}) as never;
const bad = { ...good, prompt: "According to the passage, what is PED?", difficulty: "easy", sources: src };
const fine = (p: string) => ({ ...good, prompt: p, difficulty: "easy", sources: src });

describe("quiz generation", () => {
  it("writes rejected questions again once, and never shows the rejected ones", async () => {
    generate.mockReset();
    generate
      .mockResolvedValueOnce({ covered: true, missing: "", questions: [fine("What does price elasticity of demand measure?"), bad] })
      .mockResolvedValueOnce({ covered: true, missing: "", questions: [fine("Which change does PED compare quantity demanded with?")] });
    const retry = vi.fn(async () => true);
    const r = await generateCourseTool("quiz", input(retry));
    expect(generate).toHaveBeenCalledTimes(2);
    expect(retry).toHaveBeenCalledWith(1);
    const qs = (r.content as { questions: { prompt: string; options: string[] }[] }).questions;
    expect(qs).toHaveLength(2);
    expect(qs.some((q) => /passage/i.test(q.prompt))).toBe(false);
    expect(qs.every((q) => q.options.length === 4)).toBe(true);
  });

  it("doesn't retry when the budget says no", async () => {
    generate.mockReset();
    generate.mockResolvedValueOnce({ covered: true, missing: "", questions: [fine("What does price elasticity of demand measure?"), bad] });
    const r = await generateCourseTool("quiz", input(async () => false));
    expect(generate).toHaveBeenCalledTimes(1);
    expect((r.content as { questions: unknown[] }).questions).toHaveLength(1);
  });
});
