import { describe, expect, it } from "vitest";
import { paperInfo, paperTitle } from "@/lib/bank/names";
import { mapTopic, normaliseNumber, readAnswerKey, readMarkScheme, splitAnswerSection, splitOptions, splitQuestions } from "@/lib/bank/parse";

describe("past-paper file names", () => {
  it("reads Cambridge names and pairs question paper with mark scheme", () => {
    const qp = paperInfo("0455_s23_qp_12.pdf");
    const ms = paperInfo("0455_s23_ms_12.pdf");
    expect(qp).toMatchObject({ kind: "question_paper", code: "0455", session: "June 2023", paper: "Paper 1", paperKey: "0455_s23_12" });
    expect(ms).toMatchObject({ kind: "mark_scheme", paperKey: "0455_s23_12" });
    expect(paperTitle(qp, "x")).toBe("0455 · June 2023 · Paper 1 · Question paper");
  });
  it("reads Edexcel names; the mark scheme pairs on code, paper and year", () => {
    expect(paperInfo("4EC1_01_que_20230601.pdf")).toMatchObject({ kind: "question_paper", code: "4EC1", session: "June 2023", paper: "Paper 1", paperKey: "4EC1_01_2023" });
    expect(paperInfo("4EC1_01_msc_20230824.pdf")).toMatchObject({ kind: "mark_scheme", paperKey: "4EC1_01_2023" });
  });
  it("reads plain names", () => {
    expect(paperInfo("Inflation topic MCQs.pdf").kind).toBe("topic_mcq");
    expect(paperInfo("Economics paper 1 HL markscheme May 2022.pdf")).toMatchObject({ kind: "mark_scheme", paper: "Paper 1", level: "hl", session: "May 2022" });
    expect(paperInfo("Economics paper 1 HL May 2022.pdf")).toMatchObject({ kind: "question_paper", paperKey: "p1_2022_may_hl" });
    expect(paperInfo("Economics Course Companion.pdf").kind).toBeNull();
  });

  it("reads school-style names and pairs their question papers and mark schemes", () => {
    const qp = paperInfo("2024 May TZ1 - Economics HL and SL Paper 2 - Question paper.pdf");
    const ms = paperInfo("2024-may-tz1-economics-hl-and-sl-paper-2-markscheme.pdf");
    expect(qp).toMatchObject({ kind: "question_paper", session: "May 2024", paper: "Paper 2", level: null });
    expect(ms.kind).toBe("mark_scheme");
    expect(ms.paperKey).toBe(qp.paperKey);
    // HL and SL versions, and the two time zones, stay apart.
    expect(paperInfo("2024 Nov TZ1 - Economics HL Paper 1 - Question paper.pdf").paperKey).not.toBe(paperInfo("2024 Nov TZ1 - Economics SL Paper 1 - Question paper.pdf").paperKey);
    expect(paperInfo("2024 Nov TZ1 - BM HL Paper 2 - Markscheme.pdf").paperKey).not.toBe(paperInfo("2024 Nov TZ2 - BM HL Paper 2 - Markscheme.pdf").paperKey);
    // Inserts are resources, not papers.
    expect(paperInfo("2024 May - BM HL and SL Paper 1 - Pre-released statement.pdf").kind).toBeNull();
    expect(paperInfo("2020 Feb-Mar 0450-22 - IGCSE Business Studies Paper 2 - Case study.pdf").kind).toBeNull();
    // Cambridge: same key as the board's own file names; Paper 1 of 0455 is multiple choice.
    const cie = paperInfo("2023 May-June 0455-11 - IGCSE Economics Paper 1 - Question paper.pdf");
    expect(cie).toMatchObject({ kind: "mcq_paper", code: "0455", session: "June 2023", paperKey: paperInfo("0455_s23_ms_11.pdf").paperKey });
    expect(paperInfo("2024 May-June 9708-22 - A Level Economics Paper 2 - Markscheme.pdf")).toMatchObject({ kind: "mark_scheme", paperKey: "9708_s24_22" });
  });
});

const QP = `© UCLES 2023 0455/12/M/J/23
1 Coffee is grown in many developing economies.
(a) Define opportunity cost. [2]
(b) Explain two reasons why the price of coffee may rise. [4]
.............................................................
(c) (i) Calculate the percentage change in output using Table 1.1. [2]
(ii) Discuss whether a government should subsidise coffee farmers. [8]
[Turn over
2 Which of these is a merit good?
A education
B cigarettes
C fast food
D luxury cars
3 Explain what is meant by inflation. [3]`;

describe("splitting a question paper", () => {
  const qs = splitQuestions([{ page: 2, text: QP }]);
  it("finds every marked part with its number, marks and type", () => {
    expect(qs.map((q) => [q.number, q.marks, q.type])).toEqual([
      ["1(a)", 2, "short"],
      ["1(b)", 4, "short"],
      ["1(c)(i)", 2, "data_response"],
      ["1(c)(ii)", 8, "long"],
      ["2", 1, "mcq"],
      ["3", 3, "short"],
    ]);
  });
  it("keeps the question stem with each part, drops marks, headers and answer lines", () => {
    expect(qs[0].prompt).toBe("Coffee is grown in many developing economies.\n\nDefine opportunity cost.");
    expect(qs[1].prompt).not.toMatch(/\.{5}|\[4\]|UCLES/);
  });
  it("reads A–D options", () => {
    expect(qs[4].options).toEqual(["education", "cigarettes", "fast food", "luxury cars"]);
    expect(splitOptions("Which?\nA one\nB two")).toBeNull();
  });
});

describe("reading answers", () => {
  it("reads a Cambridge MCQ key", () => {
    const key = readAnswerKey("Question Answer Marks\n1 B 1\n2 D 1\n3 A 1\n4 C 1");
    expect([...key]).toEqual([[1, 1], [2, 3], [3, 0], [4, 2]]);
    expect(readAnswerKey("Paper 2 total 3 A").size).toBe(0);
  });
  it("reads a written mark scheme by question label", () => {
    const ms = readMarkScheme([
      {
        page: 4,
        text: "Question Answer Marks\n1(a) The next best alternative forgone (1)\nwhen a choice is made (1). 2\n1(b) Award up to 2 marks for each reason. 4\n1(c)(i) (120-100)/100 x 100 = 20% 2\n2 Not used here",
      },
    ]);
    expect(ms.get("1(a)")?.text).toBe("The next best alternative forgone (1)\nwhen a choice is made (1).");
    expect(ms.get("1(c)(i)")?.text).toContain("= 20%");
    expect(normaliseNumber("1 (a) (ii)")).toBe("1(a)(ii)");
    expect(normaliseNumber("1a(ii)")).toBe("1(a)(ii)");
  });
  it("finds the printed answer list at the end of a topic-wise MCQ file", () => {
    const { questions, key } = splitAnswerSection([
      { page: 1, text: "1 Inflation is\nA rising prices\nB falling prices\nC rising output\nD falling output" },
      { page: 2, text: "Answers\n1. A\n2. C\n3. B\n4. D" },
    ]);
    expect(questions).toHaveLength(1);
    expect(key.get(1)).toBe(0);
  });
});

describe("topics", () => {
  it("maps a question to the syllabus topic it shares most words with", () => {
    const topics = ["The basic economic problem", "Inflation and deflation", "Market failure", "Allocation of resources"];
    expect(mapTopic("Explain what is meant by inflation.", topics)).toBe("Inflation and deflation");
    expect(mapTopic("Explain two causes of market failure.", topics)).toBe("Market failure");
    expect(mapTopic("Describe a cat.", topics)).toBeNull();
  });
});
