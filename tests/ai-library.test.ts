import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Fake Claude: returns whatever the test puts in `reply`.
let reply: unknown = null;
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { parse: async () => ({ stop_reason: "end_turn", parsed_output: reply }) };
  },
}));

const ai = await import("@/lib/ai");

const passages = [
  { ref: 1, title: "Economics Textbook", page: 12, content: "Price elasticity of demand measures how responsive quantity demanded is to a change in price." },
  { ref: 2, title: "Economics Textbook", page: 40, content: "A subsidy lowers the cost of production and shifts the supply curve to the right." },
];

describe("answerFromLibrary citation checks", () => {
  beforeEach(() => {
    vi.stubEnv("AI_API_KEY", "test-key");
  });

  it("keeps only claims whose quotes are found in the cited passage", async () => {
    reply = {
      covered: true,
      reason: "",
      claims: [
        { text: "PED measures responsiveness to price.", sources: [{ passage: 1, quote: "measures how responsive quantity demanded is" }] },
        { text: "Made-up claim.", sources: [{ passage: 2, quote: "taxes always raise revenue for the government" }] },
        { text: "Cites a passage that doesn't exist.", sources: [{ passage: 9, quote: "measures how responsive quantity demanded is" }] },
        { text: "Subsidies shift supply right.", sources: [{ passage: 2, quote: "shifts the supply curve to the right" }, { passage: 2, quote: "lowers the cost of production" }] },
      ],
    };
    const a = await ai.answerFromLibrary({ userId: "u", question: "q", passages });
    expect(a.covered).toBe(true);
    expect(a.claims).toEqual([
      { text: "PED measures responsiveness to price.", refs: [1] },
      { text: "Subsidies shift supply right.", refs: [2] },
    ]);
  });

  it("says the library doesn't cover it when no claim can be verified", async () => {
    reply = { covered: true, reason: "", claims: [{ text: "Unsupported.", sources: [{ passage: 1, quote: "nothing like this is in the passage text" }] }] };
    const a = await ai.answerFromLibrary({ userId: "u", question: "q", passages });
    expect(a.covered).toBe(false);
    expect(a.claims).toEqual([]);
    expect(a.reason).toMatch(/couldn't be checked/);
  });

  it("passes on the model's reason when the passages don't cover the question", async () => {
    reply = { covered: false, reason: "The passages don't discuss monetary policy.", claims: [] };
    const a = await ai.answerFromLibrary({ userId: "u", question: "q", passages });
    expect(a).toEqual({ covered: false, reason: "The passages don't discuss monetary policy.", claims: [] });
  });

  it("needs no AI call when nothing matched", async () => {
    const a = await ai.answerFromLibrary({ userId: "u", question: "q", passages: [] });
    expect(a.covered).toBe(false);
  });
});
