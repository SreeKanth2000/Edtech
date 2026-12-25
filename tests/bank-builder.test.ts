import { describe, expect, it } from "vitest";
import { parseRequest, type BuildRequest } from "@/lib/bank/intent";
import { checkPaper, evaluate, shingles, wrongSums, type CheckItem } from "@/lib/bank/checks";
import { choose, type BankItem } from "@/lib/bank/select";

/* The Paper maker's request box (fixed patterns, no AI), its checks, and how it picks to a total. */

const build = (s: string) => parseRequest(s) as BuildRequest;

describe("request box", () => {
  it("reads the example requests", () => {
    expect(build("A 20 question quiz on inflation for IGCSE Economics")).toMatchObject({
      action: "build", saveAs: "quiz", count: 20, topic: "inflation", programmeId: "igcse", subjectId: "economics",
    });
    expect(build("3 questions on motivation, 6 marks each, from IGCSE Business")).toMatchObject({
      count: 3, marksEach: 6, topic: "motivation", programmeId: "igcse", subjectId: "business",
    });
    expect(build("A 40 mark test on market failure in IB Economics")).toMatchObject({
      saveAs: "test", totalMarks: 40, count: null, topic: "market failure", programmeId: "ib", subjectId: "economics",
    });
    expect(build("3 questions on break-even from AS Level Business Paper 2")).toMatchObject({
      count: 3, topic: "break-even", programmeId: "a-level", level: "as", subjectId: "business", paper: "Paper 2",
    });
  });
  it("reads kinds, levels and boards", () => {
    expect(build("Add 5 MCQs on elasticity")).toMatchObject({ add: true, count: 5, kind: "mcq", topic: "elasticity" });
    expect(build("10 questions on fiscal policy for IB Economics HL")).toMatchObject({ level: "hl", programmeId: "ib" });
    expect(build("ten questions on unemployment from Edexcel IGCSE Economics")).toMatchObject({ count: 10, boardId: "edexcel" });
    expect(build("5 questions on Business Management for IB")).toMatchObject({ subjectId: "business-management" });
  });
  it("edits the paper", () => {
    expect(parseRequest("Swap question 2")).toEqual({ action: "swap", number: 2 });
    expect(parseRequest("remove q3")).toEqual({ action: "remove", number: 3 });
    expect(parseRequest("Move question 4 to 1")).toEqual({ action: "move", number: 4, to: 1 });
    expect(parseRequest("Start over")).toEqual({ action: "reset" });
  });
  it("says when it doesn't understand", () => {
    const r = parseRequest("write me a poem about supply");
    expect(r.action).toBe("help");
    expect(parseRequest("500 questions on trade").action).toBe("help");
  });
});

const item = (marks: number, id = `q${marks}-${Math.random()}`): BankItem => ({
  id, number: "1", prompt: `p ${id}`, options: [], correct: null, answer: null, answerStatus: "none", explanation: null,
  marks, type: "short", topic: null, paper: null, session: null, level: null, source: { resourceId: "r", title: "f", page: 1 }, answerSource: null,
});

describe("choosing to a mark total", () => {
  it("fills the total without going over", () => {
    const picked = choose([item(8), item(8), item(6), item(4), item(2), item(2), item(1)], { totalMarks: 20, count: null });
    expect(picked.reduce((s, q) => s + q.marks, 0)).toBe(20);
  });
  it("takes a count", () => {
    expect(choose([item(1), item(1), item(1)], { count: 2, totalMarks: null })).toHaveLength(2);
  });
});

const mcq = (correct: number, extra: Partial<CheckItem> = {}): CheckItem => ({
  prompt: `Which is it ${Math.random()}?`, options: ["one", "two", "three", "four"], correct, answer: null, answerStatus: "official",
  explanation: "Because.", marks: 1, type: "mcq", ...extra,
});

describe("checks", () => {
  it("checks sums in answers", () => {
    expect(evaluate("(120 − 100) / 100 × 100")).toBe(20);
    expect(evaluate("2 + x")).toBeNull();
    expect(wrongSums("(120-100)/100 x 100 = 20%")).toEqual([]);
    expect(wrongSums("40 x 3 = 130")).toHaveLength(1);
  });
  it("compares marks with the real paper", () => {
    const f = checkPaper([mcq(0)], { format: { name: "Paper 1", format: "Multiple choice", marks: 30, duration: "45 min" }, saveAs: "test" });
    expect(f.some((x) => x.level === "warn" && /out of 30/.test(x.text))).toBe(true);
  });
  it("flags repeated options, a missing key and uneven answers", () => {
    const items = [mcq(0, { options: ["a", "a", "b", "c"] }), mcq(0), mcq(0), mcq(0), mcq(0, { correct: null })];
    const text = checkPaper(items, { saveAs: "quiz" }).map((x) => x.text).join("\n");
    expect(text).toMatch(/same thing/);
    expect(text).toMatch(/no correct answer/);
    expect(text).toMatch(/uneven/);
  });
  it("flags data references, suggested answers and missing answers", () => {
    const items: CheckItem[] = [
      { ...mcq(1), answerStatus: "suggested" },
      { prompt: "Using Table 1.1, calculate the change.", options: [], correct: null, answer: null, answerStatus: "none", explanation: null, marks: 2, type: "data_response" },
    ];
    const text = checkPaper(items, { saveAs: "quiz" }).map((x) => x.text).join("\n");
    expect(text).toMatch(/Table 1\.1/);
    expect(text).toMatch(/Suggested answers \(\*\) on question 1/);
    expect(text).toMatch(/No answer yet for question 2/);
  });
  it("takes word runs for the copied-wording check", () => {
    expect(shingles("one two three four five six seven eight nine ten")).toHaveLength(3);
    expect(shingles("too short")).toEqual([]);
  });
});
