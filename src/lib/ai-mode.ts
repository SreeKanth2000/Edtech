/**
 * AI_GENERATION=true turns the Claude-written tools back on (Ask, Quiz, Test,
 * Slides, Flashcards, Notes, Lesson planner). Off by default: every tool then
 * builds from the course's own files and the question bank, with no AI.
 */
export function isAiGeneration(): boolean {
  return process.env.AI_GENERATION === "true";
}
