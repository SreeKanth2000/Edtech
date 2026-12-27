import { describe, expect, it } from "vitest";
import { parseChat, type ChatCourse } from "@/lib/chat/intent";

/* The course chat reads requests with plain rules: what to make, how much, and from where. */

const course: ChatCourse = {
  chapters: [
    { id: "u1", title: "Unit 1: Introduction to economics" },
    { id: "u2", title: "Unit 2: Microeconomics" },
    { id: "u3", title: "Unit 3: Market failure" },
  ],
  lessons: [
    { id: "l11", chapterId: "u1", title: "Scarcity and choice" },
    { id: "l21", chapterId: "u2", title: "Demand" },
    { id: "l22", chapterId: "u2", title: "Supply" },
    { id: "l23", chapterId: "u2", title: "Price elasticity of demand" },
    { id: "l31", chapterId: "u3", title: "Externalities" },
  ],
  books: ["Economics Course Companion (3rd ed.)"],
};

describe("reading a chat request", () => {
  it("quiz from Unit 2 Lesson 3: runs straight away with four options (A–D)", () => {
    const r = parseChat("Create a quiz of 10 questions from Unit 2 Lesson 3", course);
    expect(r).toMatchObject({ kind: "run", intent: { tool: "quiz", count: 10, optionCount: 4, chapterId: "u2", lessonId: "l23" } });
    // Asking for a different number of options still gives four.
    expect(parseChat("Quiz of 5 questions with 3 options on Unit 2", course).intent.optionCount).toBe(4);
  });

  it("quiz without a count: asks how many questions, and the reply fills the gap", () => {
    const r = parseChat("Create a quiz from Unit 2 Lesson 3", course);
    expect(r.kind).toBe("follow_up");
    if (r.kind === "follow_up") expect(r.question).toMatch(/how many questions/i);
    const next = parseChat("10", course, { pending: r.intent });
    expect(next).toMatchObject({ kind: "run", intent: { tool: "quiz", count: 10, optionCount: 4, lessonId: "l23" } });
  });

  it("a quiz with everything named runs straight away", () => {
    const r = parseChat("Make a quiz with 8 questions, 4 options each, on Unit 3", course);
    expect(r).toMatchObject({ kind: "run", intent: { tool: "quiz", count: 8, optionCount: 4, chapterId: "u3" } });
  });

  it("assessment of 5 questions on a topic", () => {
    const r = parseChat("Assessment of 5 questions on elasticity", course);
    expect(r).toMatchObject({ kind: "run", intent: { tool: "test", count: 5 } });
    // "elasticity" matches the lesson title "Price elasticity of demand" only partly, so it's a topic.
    expect(r.intent.lessonId ?? r.intent.topic).toBeTruthy();
  });

  it("an assessment by total marks", () => {
    const r = parseChat("A 40 mark test on market failure", course);
    expect(r).toMatchObject({ kind: "run", intent: { tool: "test", totalMarks: 40, chapterId: "u3" } });
  });

  it("flashcards for this chapter use the unit chosen on the map", () => {
    const none = parseChat("Generate flashcards for this chapter", course);
    expect(none.kind).toBe("follow_up");
    const r = parseChat("Generate flashcards for this chapter", course, { selected: { chapterId: "u2", lessonId: null } });
    expect(r).toMatchObject({ kind: "run", intent: { tool: "flashcards", chapterId: "u2", count: 15 } });
  });

  it("notes for Lesson 4 counts lessons across the course", () => {
    const r = parseChat("Prepare notes for Lesson 4", course);
    expect(r).toMatchObject({ kind: "run", intent: { tool: "notes", lessonId: "l23", chapterId: "u2" } });
  });

  it("lesson plan for Unit 1 defaults to 60 minutes; slides on a titled unit", () => {
    expect(parseChat("Lesson plan for Unit 1", course)).toMatchObject({ kind: "run", intent: { tool: "lesson_plan", chapterId: "u1", minutes: 60 } });
    expect(parseChat("Slides on market failure", course)).toMatchObject({ kind: "run", intent: { tool: "slides", chapterId: "u3", count: 8 } });
    expect(parseChat("Lesson plan for Unit 1, 45 minutes", course).intent.minutes).toBe(45);
  });

  it("a question about the material is an Ask, even when it mentions a test", () => {
    expect(parseChat("What is price elasticity of demand?", course)).toMatchObject({ kind: "run", intent: { tool: "ask" } });
    expect(parseChat("What does the exam paper ask about externalities?", course).intent.tool).toBe("ask");
  });

  it("asks one follow-up when both the count and the scope are missing", () => {
    const r = parseChat("Make a quiz", course);
    expect(r.kind).toBe("follow_up");
    if (r.kind === "follow_up") expect(r.question).toMatch(/how many questions.*which unit/i);
    const next = parseChat("10 questions with 4 options on Unit 1", course, { pending: r.intent });
    expect(next).toMatchObject({ kind: "run", intent: { tool: "quiz", count: 10, optionCount: 4, chapterId: "u1" } });
  });

  it("keeps counts within limits and reads a textbook and difficulty", () => {
    const r = parseChat("Give me 200 hard flashcards on demand from Economics Course Companion", course);
    expect(r.intent).toMatchObject({ tool: "flashcards", count: 40, difficulty: "hard", bookTitle: "Economics Course Companion (3rd ed.)" });
  });
});

describe('"this unit" and "this lesson" point at the map', () => {
  it("uses the unit or lesson picked on the map, and asks when nothing is picked", () => {
    const ch = course.chapters[0];
    const lesson = course.lessons.find((l) => l.chapterId === ch.id)!;
    const picked = parseChat("Notes on this lesson", course, { selected: { chapterId: ch.id, lessonId: lesson.id } });
    expect(picked.kind).toBe("run");
    expect([picked.intent.chapterId, picked.intent.lessonId, picked.intent.topic]).toEqual([ch.id, lesson.id, ""]);

    const none = parseChat("Notes on this unit", course);
    expect(none.kind).toBe("follow_up");
    expect(none.intent.topic).toBe("");
  });
});
