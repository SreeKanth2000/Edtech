import type { AiSource } from "@/db/schema";

/**
 * Sources as a teacher or student sees them. The AI may name an admin Library
 * file (title, chapter, page) but never shows its text or links to it, so the
 * quote is dropped for library files. A teacher's own files keep their quote.
 */
export function sourcesForViewer(sources: AiSource[] | null | undefined, admin = false): AiSource[] {
  return (sources ?? []).map((s) => (admin || s.scope === "private" ? s : { ...s, quote: "" }));
}

/** "Economics Course Companion · Unit 2: Microeconomics · page 41" */
export const sourceLine = (s: Pick<AiSource, "title" | "chapter" | "pageLabel">) => [s.title, s.chapter, s.pageLabel].filter(Boolean).join(" · ");
