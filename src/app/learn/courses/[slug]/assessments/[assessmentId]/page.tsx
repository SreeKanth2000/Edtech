import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { AnswerKey, type KeyQuestion, type QuestionGrade } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { attemptFilesFor } from "@/lib/attempt-files";
import { requireRole } from "@/lib/auth";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { answerKey, assessmentPaper, studentAssessments } from "@/lib/data/assessments";
import { isEnrolled } from "@/lib/permissions";
import { kindLabel } from "@/lib/assessment-kinds";
import { TakeForm, type PaperQuestion } from "./take-form";

export const metadata: Metadata = { title: "Assessment" };

export default async function TakeAssessmentPage({ params }: { params: Promise<{ slug: string; assessmentId: string }> }) {
  const { slug, assessmentId } = await params;
  const user = await requireRole("student");
  const db = getDb();
  const actor = { id: user.id, role: user.role };

  const course = await db.select({ id: t.courses.id, title: t.courses.title }).from(t.courses).where(eq(t.courses.slug, slug)).get();
  if (!course || !(await isEnrolled(db, actor, course.id))) notFound();

  // Visible only if published for this student (or already attempted).
  const a = (await studentAssessments(db, user.id, course.id)).find((x) => x.id === assessmentId);
  if (!a) notFound();

  const attempt = await db
    .select({ id: t.assessmentAttempts.id, answers: t.assessmentAttempts.answers, submitted_at: t.assessmentAttempts.submittedAt })
    .from(t.assessmentAttempts)
    .where(and(eq(t.assessmentAttempts.assessmentId, assessmentId), eq(t.assessmentAttempts.studentId, user.id)))
    .get();

  const back = (
    <Link href={`/learn/courses/${slug}`} className="text-sm text-brand-strong hover:underline">
      ← {course.title}
    </Link>
  );

  if (attempt) {
    // The grade only once the teacher has published it (canReadGrade).
    const [gradeRow, files] = await Promise.all([
      db
        .select({
          question_marks: t.attemptGrades.questionMarks,
          final_score: t.attemptGrades.finalScore,
          final_max: t.attemptGrades.finalMax,
          teacher_comment: t.attemptGrades.teacherComment,
          graded_by: t.attemptGrades.gradedBy,
          published_at: t.attemptGrades.publishedAt,
        })
        .from(t.attemptGrades)
        .where(eq(t.attemptGrades.attemptId, attempt.id))
        .get(),
      attemptFilesFor(db, [attempt.id]),
    ]);
    const grade = gradeRow?.published_at ? gradeRow : null;
    const pages = files[attempt.id] ?? [];
    const answers = attempt.answers ?? {};
    const handwritten = pages.length > 0 && (
      <div className="mb-6 rounded-2xl border border-line bg-surface p-6 space-y-2">
        <h2 className="font-semibold">Your handwritten pages</h2>
        <DoubtAttachments files={pages} />
      </div>
    );

    if (!grade?.published_at) {
      // Results pending: show what they submitted, with no marks or correct answers.
      const questions = (await assessmentPaper(db, actor, assessmentId)) as PaperQuestion[];
      return (
        <>
          <PageHeader
            title={a.title}
            description={`Submitted ${attempt.submitted_at.toLocaleString()}. Your answers are being marked: your grade and feedback appear here and in Assignments.`}
          />
          <div className="mb-6">{back}</div>
          {handwritten}
          {questions.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-6 space-y-4">
              <h2 className="font-semibold">Your answers</h2>
              {questions.map((q, i) => {
                const given = answers[q.id] ?? "";
                const shown = q.type === "short_answer" ? given : (q.options.find((o) => o.id === given)?.label ?? given);
                return (
                  <div key={q.id} className="space-y-1">
                    <p className="text-sm font-medium">{i + 1}. {q.prompt}</p>
                    <p className="text-sm whitespace-pre-wrap text-muted">{shown || "—"}</p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      );
    }

    // Published: canSeeAnswerKey now allows the key.
    const questions = (await answerKey(db, actor, assessmentId)) ?? [];
    return (
      <>
        <PageHeader
          title={a.title}
          description={`Your mark: ${Number(grade.final_score)} of ${Number(grade.final_max)} · ${grade.graded_by ? "Checked by your teacher" : "Marked by AI against the mark scheme"}`}
        />
        <div className="mb-6">{back}</div>
        {grade.teacher_comment && (
          <div className="mb-6 rounded-2xl border border-line bg-surface p-6">
            <h2 className="mb-2 font-semibold">Teacher&apos;s comment</h2>
            <p className="text-sm whitespace-pre-wrap">{grade.teacher_comment}</p>
          </div>
        )}
        {handwritten}
        <div className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="mb-4 font-semibold">Answer key</h2>
          <AnswerKey
            questions={questions as KeyQuestion[]}
            answers={answers}
            grades={(grade.question_marks as Record<string, QuestionGrade>) ?? {}}
          />
        </div>
      </>
    );
  }

  const paper = await assessmentPaper(db, actor, assessmentId);

  return (
    <>
      <PageHeader title={a.title} description={`${kindLabel(a.kind)}: you can submit once.`} />
      <div className="mb-6">{back}</div>
      <TakeForm slug={slug} assessmentId={assessmentId} questions={paper as PaperQuestion[]} />
    </>
  );
}
