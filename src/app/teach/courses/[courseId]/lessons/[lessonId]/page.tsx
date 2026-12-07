import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { LessonEditForm } from "./lesson-edit-form";
import { QuizEditor } from "./quiz-editor";
import { LessonSummaryPanel } from "@/components/lesson-summary";

export const metadata: Metadata = { title: "Edit lesson" };

export default async function EditLesson({
  params,
}: {
  params: Promise<{ courseId: string; lessonId: string }>;
}) {
  const { courseId, lessonId } = await params;
  const user = await requireRole("teacher");
  const supabase = await createClient();

  // Auth check
  const { data: ct } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .single();
  if (!ct) notFound();

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, title, kind, body, video_playback_id, duration_sec, is_free_preview, position")
    .eq("id", lessonId)
    .eq("course_id", courseId)
    .single();
  if (!lesson) notFound();

  // Quiz questions if kind === quiz
  const { data: quiz } = lesson.kind === "quiz"
    ? await supabase
        .from("quizzes")
        .select("id, pass_percent, questions(id, prompt, explanation, marks, position, options(id, body, is_correct, position))")
        .eq("lesson_id", lessonId)
        .single()
    : { data: null };

  // Assignment if kind === assignment
  const { data: assignment } = lesson.kind === "assignment"
    ? await supabase
        .from("assignments")
        .select("id, instructions, max_marks, due_at")
        .eq("lesson_id", lessonId)
        .single()
    : { data: null };

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}`} className="hover:text-ink">← Back to course</Link>
      </nav>
      <PageHeader title={`Edit: ${lesson.title}`} />

      <LessonEditForm lesson={lesson} courseId={courseId} />

      <div className="mt-8">
        <LessonSummaryPanel lessonId={lessonId} canRegenerate />
      </div>

      {lesson.kind === "quiz" && (
        <div className="mt-8">
          <QuizEditor lessonId={lessonId} quiz={quiz} />
        </div>
      )}

      {lesson.kind === "assignment" && assignment && (
        <div className="mt-8 rounded-2xl border border-line bg-surface p-6 space-y-2">
          <h2 className="font-semibold">Assignment settings</h2>
          <p className="text-sm text-muted">Max marks: {assignment.max_marks}</p>
          <p className="text-sm text-muted">Due: {assignment.due_at ? new Date(assignment.due_at).toLocaleDateString() : "No deadline"}</p>
          <p className="text-sm text-muted whitespace-pre-wrap">{assignment.instructions}</p>
        </div>
      )}
    </>
  );
}
