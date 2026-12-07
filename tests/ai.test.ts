import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ai = await import("@/lib/ai");

const lesson = { id: "l1", title: "Elasticity", text: "Price elasticity of demand measures responsiveness." };

describe("AI module", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reports AI as not configured when AI_API_KEY is missing or blank", () => {
    vi.stubEnv("AI_API_KEY", "");
    expect(ai.isAiConfigured()).toBe(false);
    vi.stubEnv("AI_API_KEY", "   ");
    expect(ai.isAiConfigured()).toBe(false);
  });

  it("every generator throws AiNotConfiguredError with a clear message", async () => {
    vi.stubEnv("AI_API_KEY", "");
    const calls = [
      ai.generateQuestions({ userId: "u", lessons: [lesson], kind: "quiz", count: 5, types: ["mcq"], mix: { easy: 40, medium: 40, hard: 20 } }),
      ai.regenerateQuestion({ userId: "u", lessons: [lesson], type: "mcq", difficulty: "easy", replacing: "Q", others: [] }),
      ai.explainAnswer({ userId: "u", lessons: [lesson], prompt: "Q", answer: "A" }),
      ai.summarizeNotes({ userId: "u", lesson }),
      ai.generateLessonPlan({ userId: "u", topic: "PED", minutes: 45, level: "IGCSE", lessons: [] }),
      ai.generateSlides({ userId: "u", lessons: [lesson] }),
      ai.generateWorksheet({ userId: "u", lessons: [lesson] }),
      ai.generateFlashcards({ userId: "u", lessons: [lesson] }),
    ];
    for (const call of calls) {
      await expect(call).rejects.toBeInstanceOf(ai.AiNotConfiguredError);
      await expect(call).rejects.toThrow("AI not configured");
    }
  });

  it("with a key set, refuses thin lessons before calling the API", async () => {
    vi.stubEnv("AI_API_KEY", "test-key");
    expect(ai.isAiConfigured()).toBe(true);
    await expect(ai.summarizeNotes({ userId: "u", lesson })).rejects.toBeInstanceOf(ai.AiError);
    await expect(ai.generateSlides({ userId: "u", lessons: [lesson] })).rejects.toThrow(/enough written content/);
  });
});
