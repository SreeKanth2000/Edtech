import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/app-link";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { teaches } from "@/lib/permissions";
import { LessonEditForm } from "./lesson-edit-form";
import { LessonSummaryPanel } from "@/components/lesson-summary";
import { isAiConfigured } from "@/lib/ai";
import { When } from "@/components/when";

export const metadata: Metadata = { title: "Edit lesson" };

export default async function EditLesson({
  params,
}: {
  params: Promise<{ courseId: string; lessonId: string }>;
}) {
  const { courseId, lessonId } = await params;
  const user = await requireRole("teacher");
  const db = getDb();

  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const L = t.lessons;
  const lesson = await db
    .select({ id: L.id, title: L.title, kind: L.kind, body: L.body, video_playback_id: L.videoPlaybackId, duration_sec: L.durationSec, is_free_preview: L.isFreePreview, position: L.position })
    .from(L)
    .where(and(eq(L.id, lessonId), eq(L.courseId, courseId)))
    .get();
  if (!lesson) notFound();

  // Assignment if kind === assignment
  const assignment =
    lesson.kind === "assignment"
      ? await db
          .select({ id: t.assignments.id, instructions: t.assignments.instructions, max_marks: t.assignments.maxMarks, due_at: t.assignments.dueAt })
          .from(t.assignments)
          .where(eq(t.assignments.lessonId, lessonId))
          .get()
      : null;

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}/content`} className="hover:text-ink">← Back to content</Link>
      </nav>
      <PageHeader title={`Edit: ${lesson.title}`} />

      <LessonEditForm lesson={lesson} />

      <div className="mt-8">
        <LessonSummaryPanel lessonId={lessonId} canRegenerate aiReady={isAiConfigured()} />
      </div>

      {lesson.kind === "assignment" && assignment && (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6 space-y-2">
          <h2 className="font-semibold">Assignment settings</h2>
          <p className="text-sm text-muted">Max marks: {assignment.max_marks}</p>
          <p className="text-sm text-muted">Due: <When date={assignment.due_at} fallback="No deadline" /></p>
          <p className="text-sm text-muted whitespace-pre-wrap">{assignment.instructions}</p>
        </div>
      )}
    </>
  );
}
