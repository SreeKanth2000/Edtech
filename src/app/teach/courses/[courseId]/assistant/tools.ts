import type { AiTool } from "@/lib/ai-course";

/** The assistant's tools, in tab order, with what their "count" means. */
export const TOOL_INFO: Record<AiTool, { label: string; blurb: string; count?: { label: string; min: number; max: number; value: number }; difficulty?: boolean }> = {
  ask: { label: "Ask", blurb: "Questions about the material, answered with sources." },
  quiz: { label: "Quiz", blurb: "Multiple-choice questions with answers and explanations.", count: { label: "Questions", min: 3, max: 25, value: 10 }, difficulty: true },
  test: { label: "Test", blurb: "An exam-style paper with a mark scheme.", count: { label: "Questions", min: 2, max: 15, value: 5 }, difficulty: true },
  slides: { label: "Slides", blurb: "A lesson deck you can edit and download as PowerPoint.", count: { label: "Slides", min: 4, max: 20, value: 8 } },
  flashcards: { label: "Flashcards", blurb: "Term and answer cards to publish to students.", count: { label: "Cards", min: 4, max: 40, value: 15 }, difficulty: true },
  notes: { label: "Notes", blurb: "Structured study notes to publish to the course.", count: { label: "Sections", min: 2, max: 12, value: 5 } },
  lesson_plan: { label: "Lesson plan", blurb: "Objectives, timed activities and homework." },
};

export const TOOL_ORDER = Object.keys(TOOL_INFO) as AiTool[];

/** The one page where each tool's drafts live (Ask is the course page's side panel). */
export const TOOL_SECTION: Record<AiTool, string> = {
  ask: "",
  quiz: "quizzes",
  test: "quizzes",
  slides: "slides",
  flashcards: "flashcards",
  notes: "notes",
  lesson_plan: "lesson-plans",
};

export const sectionPath = (courseId: string, tool: AiTool) => `/teach/courses/${courseId}${TOOL_SECTION[tool] ? `/${TOOL_SECTION[tool]}` : ""}`;
