import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MarkCompleteButton } from "./mark-complete-button";
import { LessonSummaryPanel } from "@/components/lesson-summary";
import { DoubtsPanel } from "./doubts-panel";
import { QuizPanel } from "./quiz-panel";

export const metadata: Metadata = { title: "Lesson" };

export default async function LessonPage({
  params,
}: {
  params: Promise<{ slug: string; lessonId: string }>;
}) {
  const { slug, lessonId } = await params;
  const user = await requireRole("student");
  const supabase = await createClient();

  // Fetch lesson (RLS ensures it belongs to a course this student is in)
  const { data: lesson } = await supabase
    .from("lessons")
    .select(
      "id, title, kind, body, video_playback_id, duration_sec, is_free_preview, course_id, chapter_id, courses(id, slug, title, qualification_id, subject)"
    )
    .eq("id", lessonId)
    .single();
  if (!lesson) notFound();

  const course = Array.isArray(lesson.courses) ? lesson.courses[0] : lesson.courses;
  if (!course || course.slug !== slug) notFound();

  // Confirm enrolment (or free-preview access)
  if (!lesson.is_free_preview) {
    const { data: enrolment } = await supabase
      .from("enrolments")
      .select("id")
      .eq("student_id", user.id)
      .eq("course_id", course.id)
      .single();
    if (!enrolment) notFound();
  }

  // Progress for this lesson
  const { data: progress } = await supabase
    .from("lesson_progress")
    .select("completed")
    .eq("student_id", user.id)
    .eq("lesson_id", lessonId)
    .single();
  const isCompleted = progress?.completed === true;

  // Prev / next lesson in this chapter
  const { data: siblings } = await supabase
    .from("lessons")
    .select("id, title, position")
    .eq("chapter_id", lesson.chapter_id)
    .order("position");
  const idx = (siblings ?? []).findIndex((l) => l.id === lessonId);
  const prev = idx > 0 ? siblings![idx - 1] : null;
  const next = idx >= 0 && idx < (siblings ?? []).length - 1 ? siblings![idx + 1] : null;

  // Quiz data (if lesson is a quiz)
  const { data: quiz } =
    lesson.kind === "quiz"
      ? await supabase
          .from("quizzes")
          .select("id, pass_percent, questions(id, prompt, explanation, marks, position, options(id, body, is_correct, position))")
          .eq("lesson_id", lessonId)
          .single()
      : { data: null };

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

      {/* Quiz */}
      {quiz && (
        <QuizPanel quiz={quiz} studentId={user.id} />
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

      <LessonSummaryPanel lessonId={lessonId} />

      {/* Doubts */}
      <DoubtsPanel lessonId={lessonId} courseId={course.id} studentId={user.id} />
    </div>
  );
}
