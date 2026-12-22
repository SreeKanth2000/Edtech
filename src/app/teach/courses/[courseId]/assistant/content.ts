import type { DraftContent, TestQuestionType } from "@/lib/ai-course";

/*
 * Checks and trims a draft the teacher edited in the browser before it is
 * saved: the tool can't change, text is length-capped, and source references
 * must point at the draft's own sources (they can be removed, never invented).
 */

const str = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};
const list = (v: unknown, max = 60): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

export function cleanContent(tool: string, raw: unknown, sourceCount: number): DraftContent | null {
  const c = obj(raw);
  if (c.tool !== tool) return null;
  const refs = (v: unknown) => [...new Set(list(v, 20).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < sourceCount))];
  switch (tool) {
    case "ask":
      return {
        tool,
        question: str(c.question, 1000),
        covered: c.covered === true,
        note: str(c.note, 500),
        answer: list(c.answer).map((a) => ({ text: str(obj(a).text), sources: refs(obj(a).sources) })),
      };
    case "quiz":
      return {
        tool,
        questions: list(c.questions).map((q) => {
          const o = obj(q);
          const options = list(o.options, 6).map((x) => str(x, 500));
          const level = o.difficulty === "easy" || o.difficulty === "hard" ? o.difficulty : "medium";
          return { prompt: str(o.prompt), options, correct: int(o.correct, 0, Math.max(options.length - 1, 0), 0), explanation: str(o.explanation), difficulty: level, sources: refs(o.sources) };
        }),
      };
    case "test": {
      const p = obj(c.paper);
      const questions = list(c.questions).map((q) => {
        const o = obj(q);
        const type: TestQuestionType = ["mcq", "short_answer", "data_response", "essay"].includes(o.type as string) ? (o.type as TestQuestionType) : "short_answer";
        const options = type === "mcq" ? list(o.options, 6).map((x) => str(x, 500)) : [];
        return {
          number: str(o.number, 20),
          type,
          prompt: str(o.prompt, 8000),
          marks: int(o.marks, 1, 50, 1),
          options,
          correct: type === "mcq" && options.length ? int(o.correct, 0, options.length - 1, 0) : null,
          markScheme: str(o.markScheme, 8000),
          sources: refs(o.sources),
        };
      });
      return { tool, paper: { name: str(p.name, 200), duration: str(p.duration, 100), totalMarks: questions.reduce((n, q) => n + q.marks, 0) }, questions };
    }
    case "slides":
      return {
        tool,
        slides: list(c.slides).map((s) => ({ title: str(obj(s).title, 300), bullets: list(obj(s).bullets, 10).map((b) => str(b, 500)), notes: str(obj(s).notes), sources: refs(obj(s).sources) })),
      };
    case "flashcards":
      return { tool, cards: list(c.cards, 100).map((x) => ({ front: str(obj(x).front, 500), back: str(obj(x).back, 2000), sources: refs(obj(x).sources) })) };
    case "notes":
      return { tool, sections: list(c.sections).map((x) => ({ heading: str(obj(x).heading, 300), body: str(obj(x).body, 10000), sources: refs(obj(x).sources) })) };
    case "lesson_plan":
      return {
        tool,
        durationMinutes: int(c.durationMinutes, 20, 180, 60),
        objectives: list(c.objectives).map((x) => ({ text: str(obj(x).text, 1000), sources: refs(obj(x).sources) })),
        activities: list(c.activities).map((x) => ({
          title: str(obj(x).title, 300),
          minutes: int(obj(x).minutes, 1, 180, 10),
          description: str(obj(x).description),
          sources: refs(obj(x).sources),
        })),
        homework: list(c.homework).map((x) => ({ text: str(obj(x).text, 2000), sources: refs(obj(x).sources) })),
      };
  }
  return null;
}
