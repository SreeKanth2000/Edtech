import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/app-link";
import { requireRole } from "@/lib/auth";
import { and, asc, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { canReadLesson } from "@/lib/permissions";
import { MarkCompleteButton } from "./mark-complete-button";
import { LessonSummaryPanel } from "@/components/lesson-summary";
import { isAiConfigured } from "@/lib/ai";
import { DoubtsPanel } from "./doubts-panel";

export const metadata: Metadata = { title: "Lesson" };

export default async function LessonPage({
  params,
}: {
  params: Promise<{ slug: string; lessonId: string }>;
}) {
  const { slug, lessonId } = await params;
  const user = await requireRole("student");
  const db = getDb();
  const L = t.lessons;

  const row = await db
    .select({
      id: L.id,
      title: L.title,
      kind: L.kind,
      body: L.body,
      video_playback_id: L.videoPlaybackId,
      duration_sec: L.durationSec,
      is_free_preview: L.isFreePreview,
      course_id: L.courseId,
      chapter_id: L.chapterId,
      course: { id: t.courses.id, slug: t.courses.slug, title: t.courses.title, status: t.courses.status },
    })
    .from(L)
    .innerJoin(t.courses, eq(t.courses.id, L.courseId))
    .where(eq(L.id, lessonId))
    .get();
  if (!row || row.course.slug !== slug) notFound();
  // Enrolled (unexpired), or a free preview of a published course; anything else is a 404.
  if (!(await canReadLesson(db, { id: user.id, role: user.role }, { courseId: row.course_id, isFreePreview: row.is_free_preview }))) notFound();
  const lesson = row;
  const course = row.course;

  const [progress, siblings] = await Promise.all([
    db
      .select({ completed: t.lessonProgress.completed })
      .from(t.lessonProgress)
      .where(and(eq(t.lessonProgress.studentId, user.id), eq(t.lessonProgress.lessonId, lessonId)))
      .get(),
    db.select({ id: L.id, title: L.title, position: L.position }).from(L).where(eq(L.chapterId, lesson.chapter_id)).orderBy(asc(L.position)),
  ]);
  const isCompleted = progress?.completed === true;

  const idx = siblings.findIndex((l) => l.id === lessonId);
  const prev = idx > 0 ? siblings[idx - 1] : null;
  const next = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1] : null;

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      {/* Breadcrumb */}
      <nav className="text-sm text-muted" aria-label="Breadcrumb">
        <Link href={`/learn/courses/${slug}`} className="hover:text-ink">
          {course.title}
        </Link>
        <span className="mx-2">›</span>
        <span className="text-ink">{lesson.title}</span>
      </nav>

      <h1 className="text-2xl font-bold tracking-tight">{lesson.title}</h1>

      {/* Video */}
      {lesson.video_playback_id && (
        <div className="overflow-hidden rounded-2xl bg-black aspect-video">
          <iframe
            src={`https://customer-stream.cloudflarestream.com/${lesson.video_playback_id}/iframe`}
            className="w-full h-full"
            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            title={lesson.title}
          />
        </div>
      )}

      {/* Notes / body */}
      {lesson.body && (
        <div
          className="prose prose-ink max-w-none rounded-2xl border border-line bg-surface p-6"
          dangerouslySetInnerHTML={{ __html: lesson.body }}
        />
      )}

      {/* Mark complete + navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        <div className="flex gap-3">
          {prev && (
            <Link
              href={`/learn/courses/${slug}/lessons/${prev.id}`}
              className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-line/30"
            >
              ← Previous
            </Link>
          )}
          {next && (
            <Link
              href={`/learn/courses/${slug}/lessons/${next.id}`}
              className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-line/30"
            >
              Next →
            </Link>
          )}
        </div>
        <MarkCompleteButton
          lessonId={lessonId}
          studentId={user.id}
          isCompleted={isCompleted}
          courseSlug={slug}
        />
      </div>

      <LessonSummaryPanel lessonId={lessonId} aiReady={isAiConfigured()} />

      {/* Doubts */}
      <DoubtsPanel lessonId={lessonId} courseId={course.id} studentId={user.id} />
    </div>
  );
}
