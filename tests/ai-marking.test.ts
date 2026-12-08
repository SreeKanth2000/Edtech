import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Fake Claude: records the request and returns whatever the test puts in `reply`.
let reply: unknown = null;
let lastRequest: { messages: { content: unknown[] }[] } | null = null;
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      parse: async (req: { messages: { content: unknown[] }[] }) => {
        lastRequest = req;
        return { stop_reason: "end_turn", parsed_output: reply };
      },
    };
  },
}));

const ai = await import("@/lib/ai");

const questions = [
  { id: "q1", type: "mcq" as const, prompt: "PED of a necessity is usually", options: [{ id: "a", label: "elastic" }, { id: "b", label: "inelastic" }], answer: "b", marks: 1 },
  { id: "q2", type: "short_answer" as const, prompt: "Define opportunity cost.", options: [], answer: "The next best alternative forgone.", marks: 4 },
];

describe("evaluateAttempt", () => {
  beforeEach(() => {
    vi.stubEnv("AI_API_KEY", "test-key");
  });

  it("marks choices exactly, clamps the AI's written marks and keeps its comments", async () => {
    reply = {
      questions: [
        { n: 1, marks: 0, comment: "Chose inelastic: correct." },
        { n: 2, marks: 9.3, comment: "Clear definition." },
      ],
      summary: "Good work.",
    };
    const r = await ai.evaluateAttempt({ questions, answers: { q1: "b", q2: "the next best thing given up" }, pages: [] });
    expect(r.marks.q1).toEqual({ marks: 1, comment: "Chose inelastic: correct." });
    expect(r.marks.q2).toEqual({ marks: 4, comment: "Clear definition." });
    expect(r.summary).toBe("Good work.");
  });

  it("sends handwritten pages and lists the ones it can't send", async () => {
    reply = { questions: [{ n: 2, marks: 2.25, comment: "Partly right." }], summary: "" };
    const r = await ai.evaluateAttempt({
      questions,
      answers: {},
      pages: [
        { name: "p1.jpg", mediaType: "image/jpeg", data: Buffer.from("img") },
        { name: "p2.pdf", mediaType: "application/pdf", data: Buffer.from("pdf") },
        { name: "huge.png", mediaType: "image/png", data: Buffer.alloc(ai.MAX_REVIEW_IMAGE_BYTES + 1) },
      ],
    });
    const types = (lastRequest!.messages[0].content as { type: string }[]).map((b) => b.type);
    expect(types).toEqual(["image", "document", "text"]);
    expect(r.notRead).toEqual(["huge.png"]);
    expect(r.marks.q1.marks).toBe(0);
    expect(r.marks.q2.marks).toBe(2.5);
  });

  it("refuses to run without a key", async () => {
    vi.stubEnv("AI_API_KEY", "");
    await expect(ai.evaluateAttempt({ questions, answers: {}, pages: [] })).rejects.toBeInstanceOf(ai.AiNotConfiguredError);
  });
});

describe("clampMarks", () => {
  it("rounds to half marks within 0..max", () => {
    expect(ai.clampMarks(2.3, 4)).toBe(2.5);
    expect(ai.clampMarks(-1, 4)).toBe(0);
    expect(ai.clampMarks(Number.NaN, 4)).toBe(0);
  });
});
