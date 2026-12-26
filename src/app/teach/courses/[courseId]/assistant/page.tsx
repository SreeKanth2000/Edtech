import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { sectionPath } from "./tools";

/**
 * The AI assistant page is gone: each tool now lives in its section (Quizzes,
 * Slides, Flashcards, Notes, Lesson planner) and new ones are made in the
 * course chat on the course page. Old links, including ?draft=<id>, land in the right place.
 */
export default async function OldAssistant({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<{ draft?: string }> }) {
  const [{ courseId }, { draft }] = await Promise.all([params, searchParams]);
  await requireRole("teacher");
  const d = draft
    ? await getDb().select({ tool: t.aiDrafts.tool }).from(t.aiDrafts).where(and(eq(t.aiDrafts.id, draft), eq(t.aiDrafts.courseId, courseId))).get()
    : undefined;
  if (!d) redirect(`/teach/courses/${courseId}`);
  redirect(d.tool === "ask" ? `/teach/courses/${courseId}` : `${sectionPath(courseId, d.tool)}?draft=${draft}#draft`);
}
