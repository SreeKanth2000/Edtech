import { kindLabel } from "@/lib/assessment-kinds";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import type { KeyQuestion, QuestionGrade } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { attemptFilesFor } from "@/lib/attempt-files";
import { requireRole } from "@/lib/auth";
import { and, asc, eq } from "drizzle-orm";
import { getDb, t as T } from "@/db";
import { canGradeStudent, teaches } from "@/lib/permissions";
import { AiReviewPanel, type ReviewStatus } from "./ai-review";
import { MarkForm } from "./mark-form";
import { formatDateTime } from "@/lib/dates";
import { viewerTimeZone } from "@/lib/viewer-tz";

export const metadata: Metadata = { title: "Mark attempt" };

const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));

export default async function MarkAttemptPage({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string; attemptId: string }>;
}) {
  const { courseId, assessmentId, attemptId } = await params;
  const user = await requireRole("teacher");
  const tz = await viewerTimeZone();
  const db = getDb();
  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const A = T.assessments;
  const aRow = await db
    .select({ id: A.id, title: A.title, kind: A.kind, closes_at: A.closesAt, batch_name: T.batches.name })
    .from(A)
    .leftJoin(T.batches, eq(T.batches.id, A.batchId))
    .where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)))
    .get();
  if (!aRow) notFound();
  const a = { ...aRow, batch: aRow.batch_name ? { name: aRow.batch_name } : null };

  const tRow = await db
    .select({ id: T.assessmentAttempts.id, student_id: T.assessmentAttempts.studentId, answers: T.assessmentAttempts.answers, submitted_at: T.assessmentAttempts.submittedAt, full_name: T.profiles.fullName })
    .from(T.assessmentAttempts)
    .innerJoin(T.profiles, eq(T.profiles.id, T.assessmentAttempts.studentId))
    .where(and(eq(T.assessmentAttempts.id, attemptId), eq(T.assessmentAttempts.assessmentId, assessmentId)))
    .get();
  // Only the student's own (batch) teacher marks it.
  if (!tRow || !(await canGradeStudent(db, { id: user.id, role: user.role }, { studentId: tRow.student_id, courseId }))) notFound();
  const t = { ...tRow, submitted_at: tRow.submitted_at.toISOString(), student: { profile: { full_name: tRow.full_name } } };

  const Q = T.assessmentQuestions;
  // Teacher of this course (checked above): full key, grade and the AI review.
  const [questions, files, gradeRow, reviewRow] = await Promise.all([
    db
      .select({ id: Q.id, type: Q.type, prompt: Q.prompt, options: Q.options, answer: Q.answer, explanation: Q.explanation, marks: Q.marks })
      .from(Q)
      .where(eq(Q.assessmentId, assessmentId))
      .orderBy(asc(Q.position)),
    attemptFilesFor(db, [attemptId]),
    db
      .select({ question_marks: T.attemptGrades.questionMarks, teacher_comment: T.attemptGrades.teacherComment, graded_at: T.attemptGrades.gradedAt, published_at: T.attemptGrades.publishedAt })
      .from(T.attemptGrades)
      .where(eq(T.attemptGrades.attemptId, attemptId))
      .get(),
    db
      .select({ status: T.attemptAiReviews.status, marks: T.attemptAiReviews.marks, summary: T.attemptAiReviews.summary, error: T.attemptAiReviews.error, updated_at: T.attemptAiReviews.updatedAt })
      .from(T.attemptAiReviews)
      .where(eq(T.attemptAiReviews.attemptId, attemptId))
      .get(),
  ]);
  const grade = gradeRow ?? null;
  const review = reviewRow ?? null;

  const student = one(t.student as { profile: unknown } | { profile: unknown }[] | null);
  const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
  const batch = one(a.batch as { name: string } | { name: string }[] | null);
  const pages = files[attemptId] ?? [];
  const status = ((review?.status as ReviewStatus | undefined) ?? "none") as ReviewStatus;
  const updatedAt = review?.updated_at ? review.updated_at.getTime() : 0;
  const stale = status === "running" && Date.now() - updatedAt > 3 * 60 * 1000;
  const aiMarks = status === "done" ? ((review?.marks as Record<string, QuestionGrade>) ?? {}) : {};
  const published = Boolean(grade?.published_at);

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/teach/grading" className="hover:text-ink">← Grading queue</Link>
        <span className="mx-2">·</span>
        <Link href={`/teach/courses/${courseId}/tests/${assessmentId}`} className="hover:text-ink">{a.title}</Link>
      </nav>
      <PageHeader
        title={`${profile?.full_name || "Student"} · ${a.title}`}
        description={`${kindLabel(a.kind)} · ${batch?.name ?? "All batches of this course"} · submitted ${formatDateTime(t.submitted_at, tz)}${
          grade ? ` · ${published ? "published" : "marked (not published)"} ${formatDateTime(grade.published_at ?? grade.graded_at, tz)}` : ""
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
        closes={a.closes_at ? formatDateTime(a.closes_at, tz) : null}
        ai={aiMarks}
        comment={grade ? ((grade.teacher_comment as string | null) ?? "") : status === "done" ? ((review?.summary as string | null) ?? "") : ""}
      />
    </>
  );
}
