import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import type { QuestionGrade } from "@/components/answer-key";
import { QuestionHead } from "@/components/rich-text";
import { PageHeader } from "@/components/app-shell";
import { DoubtAttachments } from "@/components/doubt-attachments";
import { attemptFilesFor } from "@/lib/attempt-files";
import { requireRole } from "@/lib/auth";
import { and, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { assessmentPaper, paperQuestionIds, releaseDueResults, startPaper, studentAssessments } from "@/lib/data/assessments";
import { quizState } from "@/lib/quiz-window";
import { isEnrolled } from "@/lib/permissions";
import { kindLabel } from "@/lib/assessment-kinds";
import { StartPaper, TakeForm, type PaperQuestion } from "./take-form";

const when = (d: Date | null) => (d ? d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "");

export const metadata: Metadata = { title: "Assessment" };

export default async function TakeAssessmentPage({ params }: { params: Promise<{ slug: string; assessmentId: string }> }) {
  const { slug, assessmentId } = await params;
  const user = await requireRole("student");
  const db = getDb();
  const actor = { id: user.id, role: user.role };

  const course = await db.select({ id: t.courses.id, title: t.courses.title }).from(t.courses).where(eq(t.courses.slug, slug)).get();
  if (!course || !(await isEnrolled(db, actor, course.id))) notFound();

  // Results that are due (quiz closed, or released early) reach students now.
  await releaseDueResults(db, new Date(), assessmentId);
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
      // Until results are released: only "Submitted". No marks, answers or feedback, so nothing can be passed on.
      return (
        <>
          <PageHeader title={a.title} description={`${kindLabel(a.kind)} · ${course.title}`} />
          <div className="mb-6">{back}</div>
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-1">
            <h2 className="font-semibold">Submitted</h2>
            <p className="text-sm text-muted">
              Sent {when(attempt.submitted_at)}. Your mark and feedback appear here and in Assignments
              {a.closesAt ? ` after the quiz closes on ${when(a.closesAt)}` : " once your teacher releases the results"}.
            </p>
          </div>
        </>
      );
    }

    // Published: the score, each question's marks and feedback, and the student's own answers.
    // Never the answer key or the reasons: those stay with the teacher (canSeeAnswerKey).
    const all = (await assessmentPaper(db, actor, assessmentId)) as PaperQuestion[];
    const own = await paperQuestionIds(db, assessmentId, user.id);
    const questions = own ? own.flatMap((id) => all.filter((q) => q.id === id)) : all;
    const marks = (grade.question_marks as Record<string, QuestionGrade>) ?? {};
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
          <h2 className="mb-4 font-semibold">Your answers and marks</h2>
          <ol className="space-y-5">
            {questions.map((q, i) => {
              const given = answers[q.id] ?? "";
              const shown = q.type === "short_answer" ? given : (q.options.find((o) => o.id === given)?.label ?? given);
              const m = marks[q.id];
              return (
                <li key={q.id} className="space-y-1.5">
                  <QuestionHead n={i + 1} prompt={q.prompt} />
                  <p className="text-sm"><span className="text-muted">Your answer:</span> <span className="whitespace-pre-wrap">{shown || "—"}</span></p>
                  <p className="text-sm">
                    <span className="font-semibold tabular-nums">{m ? Number(m.marks) : 0} / {q.marks} mark{q.marks === 1 ? "" : "s"}</span>
                    {m?.comment && <span className="text-muted"> · {m.comment}</span>}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </>
    );
  }

  const now = new Date();
  const state = quizState(a, now);
  const header = (text: string) => (
    <>
      <PageHeader title={a.title} description={`${kindLabel(a.kind)} · ${course.title} · ${text}`} />
      <div className="mb-6">{back}</div>
    </>
  );
  const notice = (title: string, body: string) => (
    <div className="rounded-2xl border border-line bg-surface p-6 space-y-1">
      <h2 className="font-semibold">{title}</h2>
      <p className="text-sm text-muted">{body}</p>
    </div>
  );
  if (state === "upcoming") return <>{header(`opens ${when(a.opensAt)}`)}{notice("Not open yet", `This ${kindLabel(a.kind).toLowerCase()} opens ${when(a.opensAt)}${a.closesAt ? ` and closes ${when(a.closesAt)}` : ""}.`)}</>;
  if (state !== "open") return <>{header("closed")}{notice("Closed", `This ${kindLabel(a.kind).toLowerCase()} closed ${when(a.closesAt)}. You didn't submit an attempt.`)}</>;

  const rules = `one attempt${a.timeLimitMinutes ? ` · ${a.timeLimitMinutes} minutes once you start` : ""}${a.closesAt ? ` · closes ${when(a.closesAt)}` : ""}`;
  // A timed paper starts only when the student presses Start, so opening the page doesn't run their clock.
  if (a.timeLimitMinutes && !(await paperQuestionIds(db, assessmentId, user.id))) {
    return (
      <>
        {header(rules)}
        <StartPaper slug={slug} assessmentId={assessmentId} minutes={a.timeLimitMinutes} closesAt={a.closesAt ? when(a.closesAt) : null} />
      </>
    );
  }
  const paper = await startPaper(db, actor, assessmentId, now);
  if (!paper) return <>{header("time's up")}{notice("Time's up", "Your time for this paper has run out.")}</>;

  return (
    <>
      {header(rules)}
      <TakeForm
        slug={slug}
        assessmentId={assessmentId}
        questions={paper.questions as PaperQuestion[]}
        deadline={paper.deadlineAt ? paper.deadlineAt.toISOString() : null}
      />
    </>
  );
}
