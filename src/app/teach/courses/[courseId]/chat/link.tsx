import Link from "@/components/app-link";
import type { AiTool } from "@/lib/ai-course";

/*
 * Every "make one" entry point now opens the course chat with a request filled
 * in (and the unit or lesson picked on the map), so the teacher only presses Send.
 */

const PROMPT: Record<Exclude<AiTool, "ask">, string> = {
  quiz: "A quiz of 10 questions with 4 options on this unit",
  test: "An assessment of 5 questions on this unit",
  slides: "Slides on this unit",
  flashcards: "Flashcards for this unit",
  notes: "Notes for this unit",
  lesson_plan: "A lesson plan for this unit",
};

export function chatHref(courseId: string, tool?: Exclude<AiTool, "ask">, at: { chapter?: string | null; lesson?: string | null } = {}): string {
  const q = new URLSearchParams();
  if (tool) q.set("prompt", PROMPT[tool]);
  if (at.chapter) q.set("chapter", at.chapter);
  if (at.lesson) q.set("lesson", at.lesson);
  const s = q.toString();
  return `/teach/courses/${courseId}${s ? `?${s}` : ""}`;
}

/** The section pages' way in: new drafts are made in the course chat. */
export function ChatCta({ courseId, tool, what }: { courseId: string; tool: Exclude<AiTool, "ask">; what: string }) {
  return (
    <Link
      href={chatHref(courseId, tool)}
      className="lift group mb-6 flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface px-5 py-4 hover:border-brand-strong/40"
    >
      <span>
        <span className="block font-semibold">Make {what} in the course chat</span>
        <span className="block text-sm text-muted">Ask in plain words, e.g. &ldquo;{PROMPT[tool]}&rdquo;. It stays a draft here until you approve it.</span>
      </span>
      <span aria-hidden className="text-lg text-brand-strong transition-transform duration-[var(--dur-ui)] ease-[var(--ease-out)] group-hover:translate-x-0.5">
        →
      </span>
    </Link>
  );
}
