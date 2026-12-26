import type { ToolResult } from "@/lib/ai-course";

/*
 * Hybrid quizzes and tests: past-paper questions from the question bank come first, and
 * Claude writes only the rest. These put the two halves together.
 */
/** Keeps the first `n` questions of a quiz or test (and its total marks right). */
export function trimQuestions(r: ToolResult, n: number) {
  const c = r.content;
  if (c.tool === "quiz") c.questions = c.questions.slice(0, n);
  if (c.tool === "test") {
    c.questions = c.questions.slice(0, n);
    c.paper.totalMarks = c.questions.reduce((s, q) => s + q.marks, 0);
  }
}

/** Bank questions first, then the AI's, with the AI's source references moved past the bank's. */
export function mergeQuestions(bank: ToolResult, ai: ToolResult): ToolResult {
  const offset = bank.sources.length;
  const shift = <T extends { sources: number[] }>(q: T): T => ({ ...q, sources: q.sources.map((i) => i + offset) });
  const sources = [...bank.sources, ...ai.sources];
  if (bank.content.tool === "quiz" && ai.content.tool === "quiz") {
    return { title: ai.title, sources, content: { tool: "quiz", questions: [...bank.content.questions, ...ai.content.questions.map(shift)] } };
  }
  if (bank.content.tool === "test" && ai.content.tool === "test") {
    const questions = [...bank.content.questions, ...ai.content.questions.map(shift)].map((q, i) => ({ ...q, number: String(i + 1) }));
    return { title: ai.title, sources, content: { tool: "test", paper: { ...ai.content.paper, totalMarks: questions.reduce((s, q) => s + q.marks, 0) }, questions } };
  }
  return ai;
}
