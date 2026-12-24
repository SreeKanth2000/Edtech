import { kindLabel } from "@/lib/assessment-kinds";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { AnswerKey, type KeyQuestion, type QuestionGrade } from "@/components/answer-key";
import { PageHeader } from "@/components/app-shell";
import { isAiConfigured } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { PublishResults } from "./publish-results";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, t as T } from "@/db";
import { teaches } from "@/lib/permissions";
import { taughtBy } from "@/lib/data/roster";
import { DetailsForm } from "./details-form";
import { QuestionList } from "./question-list";
import type { AssessmentKind } from "@/lib/assessment-kinds";
import { StatusToggle } from "./status-toggle";

export const metadata: Metadata = { title: "Assessment" };

export default async function AssessmentEditor({
  params,
}: {
  params: Promise<{ courseId: string; assessmentId: string }>;
}) {
  const { courseId, assessmentId } = await params;
  const user = await requireRole("teacher");
  const db = getDb();
  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const A = T.assessments;
  const aRow = await db
    .select({ id: A.id, title: A.title, kind: A.kind, status: A.status, lesson_ids: A.lessonIds, batch_id: A.batchId, chapter_title: T.chapters.title, batch_name: T.batches.name })
    .from(A)
    .innerJoin(T.chapters, eq(T.chapters.id, A.chapterId))
    .leftJoin(T.batches, eq(T.batches.id, A.batchId))
    .where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)))
    .get();
  if (!aRow) notFound();
  const a = { ...aRow, chapter: { title: aRow.chapter_title }, batch: aRow.batch_name ? { name: aRow.batch_name } : null };

  const Q = T.assessmentQuestions;
  const [questions, lessons, attemptRows, batches] = await Promise.all([
    db
      .select({ id: Q.id, position: Q.position, type: Q.type, difficulty: Q.difficulty, prompt: Q.prompt, options: Q.options, answer: Q.answer, explanation: Q.explanation, marks: Q.marks, source_lesson_id: Q.sourceLessonId })
      .from(Q)
      .where(eq(Q.assessmentId, assessmentId))
      .orderBy(asc(Q.position)),
    a.lesson_ids.length ? db.select({ id: T.lessons.id, title: T.lessons.title }).from(T.lessons).where(inArray(T.lessons.id, a.lesson_ids)) : [],
    db
      .select({
        id: T.assessmentAttempts.id,
        answers: T.assessmentAttempts.answers,
        score: T.assessmentAttempts.score,
        max_score: T.assessmentAttempts.maxScore,
        submitted_at: T.assessmentAttempts.submittedAt,
        full_name: T.profiles.fullName,
        final_score: T.attemptGrades.finalScore,
        final_max: T.attemptGrades.finalMax,
        question_marks: T.attemptGrades.questionMarks,
        published_at: T.attemptGrades.publishedAt,
        review_status: T.attemptAiReviews.status,
      })
      .from(T.assessmentAttempts)
      .innerJoin(T.assessments, eq(T.assessments.id, T.assessmentAttempts.assessmentId))
      .innerJoin(T.profiles, eq(T.profiles.id, T.assessmentAttempts.studentId))
      .leftJoin(T.attemptGrades, eq(T.attemptGrades.attemptId, T.assessmentAttempts.id))
      .leftJoin(T.attemptAiReviews, eq(T.attemptAiReviews.attemptId, T.assessmentAttempts.id))
      // Only this teacher's own students' attempts (their batches).
      .where(and(eq(T.assessmentAttempts.assessmentId, assessmentId), taughtBy(db, user.id, T.assessmentAttempts.studentId, T.assessments.courseId)))
      .orderBy(desc(T.assessmentAttempts.submittedAt)),
    db.select({ id: T.batches.id, name: T.batches.name }).from(T.batches).where(and(eq(T.batches.courseId, courseId), eq(T.batches.teacherId, user.id))).orderBy(asc(T.batches.number)),
  ]);
  const attempts = attemptRows.map((r) => ({
    id: r.id,
    answers: r.answers,
    score: r.score,
    max_score: r.max_score,
    submitted_at: r.submitted_at.toISOString(),
    student: { profile: { full_name: r.full_name } },
    grade:
      r.final_score != null
        ? { final_score: r.final_score, final_max: r.final_max!, question_marks: r.question_marks ?? {}, published_at: r.published_at?.toISOString() ?? null }
        : null,
    review: r.review_status ? { status: r.review_status } : null,
  }));

  const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
  const lessonTitles = Object.fromEntries(lessons.map((l) => [l.id, l.title]));
  const qs = questions as (KeyQuestion & { position: number; difficulty: string; source_lesson_id: string | null })[];
  const chapter = one(a.chapter as { title: string } | { title: string }[] | null);
  const batch = one(a.batch as { name: string } | { name: string }[] | null);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={a.title}
          description={`${kindLabel(a.kind)} · ${chapter?.title ?? "Whole course"} · ${batch?.name ?? "All batches of this course"}`}
        />
        <StatusToggle courseId={courseId} assessmentId={assessmentId} status={a.status as "draft" | "published"} />
      </div>

      <p className="mb-6 text-sm text-muted">
        {a.status === "draft" ? "Draft: students can't see this yet." : "Published: visible to students."} Source lessons:{" "}
        {Object.values(lessonTitles).join(", ") || "—"}.{" "}
        <Link href={`/teach/courses/${courseId}/quizzes`} className="text-brand-strong hover:underline">All quizzes</Link>
      </p>

      <DetailsForm
        courseId={courseId}
        assessmentId={assessmentId}
        initial={{ title: a.title as string, kind: a.kind as AssessmentKind, batchId: (a.batch_id as string | null) ?? null }}
        batches={(batches ?? []) as { id: string; name: string }[]}
        attempts={attempts?.length ?? 0}
      />

      <QuestionList courseId={courseId} assessmentId={assessmentId} questions={qs} lessonTitles={lessonTitles} aiReady={isAiConfigured()} />

      <section className="mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Results ({attempts?.length ?? 0})</h2>
          <PublishResults
            courseId={courseId}
            assessmentId={assessmentId}
            ready={(attempts ?? []).filter((t) => {
              const g = one(t.grade as { published_at: string | null } | { published_at: string | null }[] | null);
              return g && !g.published_at;
            }).length}
          />
        </div>
        {!attempts || attempts.length === 0 ? (
          <p className="text-sm text-muted">No attempts yet.</p>
        ) : (
          <ul className="space-y-3">
            {attempts.map((t) => {
              const student = one(t.student as { profile: unknown } | { profile: unknown }[] | null);
              const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
              type Grade = { final_score: number; final_max: number; question_marks: Record<string, QuestionGrade>; published_at: string | null };
              const grade = one(t.grade as Grade | Grade[] | null);
              const review = one(t.review as { status: string } | { status: string }[] | null);
              const state = grade
                ? `${grade.published_at ? "Published" : "Marked, not published"}: ${Number(grade.final_score)} / ${Number(grade.final_max)}`
                : review?.status === "done"
                  ? "AI reviewed · needs your marks"
                  : review?.status === "running" || review?.status === "pending"
                    ? "AI reviewing…"
                    : "Needs marking";
              return (
                <li key={t.id}>
                  <details className="rounded-2xl border border-line bg-surface">
                    <summary className="flex cursor-pointer flex-wrap justify-between gap-2 px-5 py-4">
                      <span className="font-medium">{profile?.full_name || "Student"}</span>
                      <span className="text-sm text-muted">
                        {state} · {new Date(t.submitted_at).toLocaleString()}
                      </span>
                    </summary>
                    <div className="border-t border-line p-5 space-y-4">
                      <Link
                        href={`/teach/courses/${courseId}/quizzes/${assessmentId}/attempts/${t.id}`}
                        className="inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand/90 transition"
                      >
                        {grade ? "Change marks" : "Mark this attempt"}
                      </Link>
                      <AnswerKey
                        questions={qs}
                        answers={(t.answers as Record<string, string>) ?? {}}
                        grades={grade ? (grade.question_marks ?? {}) : undefined}
                      />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
