import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import type { KeyQuestion, QuestionGrade } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { attemptFilesFor } from "@/lib/attempt-files";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AiReviewPanel, type ReviewStatus } from "./ai-review";
import { MarkForm } from "./mark-form";

export const metadata: Metadata = { title: "Mark attempt" };

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

export default async function MarkAttemptPage({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string; attemptId: string }>;
}) {
  const { courseId, assessmentId, attemptId } = await params;
  const user = await requireRole("teacher");
  const supabase = await createClient();

  const { data: ct } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!ct) notFound();

  const { data: a } = await supabase
    .from("assessments")
    .select("id, title, kind, batch:batches(name)")
    .eq("id", assessmentId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!a) notFound();

  const { data: t } = await supabase
    .from("assessment_attempts")
    .select("id, answers, submitted_at, student:students(profile:profiles(full_name))")
    .eq("id", attemptId)
    .eq("assessment_id", assessmentId)
    .maybeSingle();
  if (!t) notFound();

  const [{ data: questions }, files, { data: grade }, { data: review }] = await Promise.all([
    supabase
      .from("assessment_questions")
      .select("id, type, prompt, options, answer, explanation, marks")
      .eq("assessment_id", assessmentId)
      .order("position"),
    attemptFilesFor(supabase, [attemptId]),
    supabase
      .from("attempt_grades")
      .select("question_marks, teacher_comment, graded_at, published_at")
      .eq("attempt_id", attemptId)
      .maybeSingle(),
    // RLS: only this course's teachers and admins can read AI reviews.
    supabase.from("attempt_ai_reviews").select("status, marks, summary, error, updated_at").eq("attempt_id", attemptId).maybeSingle(),
  ]);

  const student = one(t.student as { profile: unknown } | { profile: unknown }[] | null);
  const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
  const batch = one(a.batch as { name: string } | { name: string }[] | null);
  const pages = files[attemptId] ?? [];
  const status = ((review?.status as ReviewStatus | undefined) ?? "none") as ReviewStatus;
  const updatedAt = review?.updated_at ? new Date(review.updated_at as string).getTime() : 0;
  const stale = status === "running" && Date.now() - updatedAt > 3 * 60 * 1000;
  const aiMarks = status === "done" ? ((review?.marks as Record<string, QuestionGrade>) ?? {}) : {};
  const published = Boolean(grade?.published_at);

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/teach/grading" className="hover:text-ink">← Grading queue</Link>
        <span className="mx-2">·</span>
        <Link href={`/teach/courses/${courseId}/assessments/${assessmentId}`} className="hover:text-ink">{a.title}</Link>
      </nav>
      <PageHeader
        title={`${profile?.full_name || "Student"} · ${a.title}`}
        description={`${a.kind === "test" ? "Test" : "Quiz"} · ${batch?.name ?? "All enrolled students"} · submitted ${new Date(
          t.submitted_at,
        ).toLocaleString()}${
          grade ? ` · ${published ? "published" : "marked (not published)"} ${new Date((grade.published_at ?? grade.graded_at) as string).toLocaleString()}` : ""
        }`}
      />

      <AiReviewPanel
        courseId={courseId}
        assessmentId={assessmentId}
        attemptId={attemptId}
        status={status}
        summary={(review?.summary as string | null) ?? ""}
        error={(review?.error as string | null) ?? ""}
        stale={stale}
      />

      <div className="mb-6 rounded-2xl border border-line bg-surface p-6 space-y-2">
        <h2 className="font-semibold">Handwritten pages</h2>
        {pages.length > 0 ? (
          <DoubtAttachments files={pages} />
        ) : (
          <p className="text-sm text-muted">No pages uploaded: mark the typed answers below.</p>
        )}
      </div>

      <MarkForm
        // Fills in again when the AI review arrives, until the teacher has saved marks.
        key={grade ? "graded" : `${status}-${updatedAt}`}
        courseId={courseId}
        assessmentId={assessmentId}
        attemptId={attemptId}
        questions={(questions ?? []) as KeyQuestion[]}
        answers={(t.answers as Record<string, string>) ?? {}}
        grades={grade ? ((grade.question_marks as Record<string, QuestionGrade>) ?? {}) : null}
        published={published}
        ai={aiMarks}
        comment={grade ? ((grade.teacher_comment as string | null) ?? "") : status === "done" ? ((review?.summary as string | null) ?? "") : ""}
      />
    </>
  );
}
