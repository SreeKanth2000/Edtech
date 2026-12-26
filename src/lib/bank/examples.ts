import "server-only";
import type { Db } from "@/db";
import type { ToolOptions } from "@/lib/ai-course";
import type { BankScope } from "./scope";
import { findCandidates } from "./select";

/**
 * A few real written past-paper questions of the course's board, subject,
 * level (and paper, when one is chosen), preferring ones with an official
 * mark scheme, as a format guide for AI-written tests. Never another
 * teacher's private papers. Empty when the course isn't linked to a subject.
 */
export async function formatExamples(db: Db, scope: BankScope, paper: string | null, viewerId: string, limit = 5): Promise<NonNullable<ToolOptions["examples"]>> {
  if (!scope.subjectId) return [];
  const base = {
    subjectId: scope.subjectId,
    programmeId: scope.programmeId,
    boardId: scope.boardId,
    level: scope.level,
    topic: null,
    kind: "written" as const,
    count: null,
    totalMarks: null,
    marksEach: null,
    viewerId,
  };
  let pool = await findCandidates(db, { ...base, paper }, [], 60);
  if (!pool.length && paper) pool = await findCandidates(db, { ...base, paper: null }, [], 60);
  // Ones with a real mark scheme first, then a spread of mark values (short and long questions).
  const withScheme = pool.filter((q) => q.answer && (q.answerStatus === "official" || q.answerStatus === "printed"));
  const ranked = [...withScheme, ...pool.filter((q) => !withScheme.includes(q))];
  const picked: typeof pool = [];
  const marksSeen = new Set<number>();
  for (const q of ranked) {
    if (marksSeen.has(q.marks) || picked.length >= limit) continue;
    marksSeen.add(q.marks);
    picked.push(q);
  }
  for (const q of ranked) if (picked.length < limit && !picked.includes(q)) picked.push(q);
  return picked.map((q) => ({
    label: [q.paper, q.session].filter(Boolean).join(", ") || q.source.title,
    prompt: q.prompt,
    marks: q.marks,
    markScheme: q.answer,
  }));
}
