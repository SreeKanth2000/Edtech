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
import { missionBlocker, missionGameOptions } from "@/lib/arena/mission-games";
import { gameById } from "@/lib/arena/games";
import { publishTargets } from "@/lib/data/publish";
import { quizState, wholeQuestions } from "@/lib/quiz-window";
import { formatDateTime } from "@/lib/dates";
import { viewerTimeZone } from "@/lib/viewer-tz";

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
    .select({
      id: A.id,
      title: A.title,
      kind: A.kind,
      status: A.status,
      lesson_ids: A.lessonIds,
      batch_id: A.batchId,
      chapter_title: T.chapters.title,
      opensAt: A.opensAt,
      closesAt: A.closesAt,
      timeLimitMinutes: A.timeLimitMinutes,
      questionsPerStudent: A.questionsPerStudent,
      resultsReleasedAt: A.resultsReleasedAt,
      games: A.games,
      attemptsAllowed: A.attemptsAllowed,
    })
    .from(A)
    .innerJoin(T.chapters, eq(T.chapters.id, A.chapterId))
    .where(and(eq(A.id, assessmentId), eq(A.courseId, courseId)))
    .get();
  if (!aRow) notFound();
  const audience = await db
    .select({ id: T.batches.id, name: T.batches.name, teacherId: T.batches.teacherId, releasedAt: T.assessmentBatches.releasedAt })
    .from(T.assessmentBatches)
    .innerJoin(T.batches, eq(T.batches.id, T.assessmentBatches.batchId))
    .where(eq(T.assessmentBatches.assessmentId, assessmentId))
    .orderBy(asc(T.batches.number));
  const a = { ...aRow, chapter: { title: aRow.chapter_title } };

  const Q = T.assessmentQuestions;
  const [questions, lessons, attemptRows, batches, papers] = await Promise.all([
    db
      .select({ id: Q.id, position: Q.position, type: Q.type, difficulty: Q.difficulty, prompt: Q.prompt, options: Q.options, answer: Q.answer, explanation: Q.explanation, marks: Q.marks, source_lesson_id: Q.sourceLessonId })
      .from(Q)
      .where(eq(Q.assessmentId, assessmentId))
      .orderBy(asc(Q.position)),
    a.lesson_ids.length ? db.select({ id: T.lessons.id, title: T.lessons.title }).from(T.lessons).where(inArray(T.lessons.id, a.lesson_ids)) : [],
    db
      .select({
        id: T.assessmentAttempts.id,
        student_id: T.assessmentAttempts.studentId,
        answers: T.assessmentAttempts.answers,
        graded_by: T.attemptGrades.gradedBy,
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
    publishTargets(db, { id: user.id, role: user.role }, courseId),
    db.select({ studentId: T.assessmentPapers.studentId, ids: T.assessmentPapers.questionIds }).from(T.assessmentPapers).where(eq(T.assessmentPapers.assessmentId, assessmentId)),
  ]);
  const paperOf = new Map(papers.map((p) => [p.studentId, p.ids]));
  const attempts = attemptRows.map((r) => ({
    id: r.id,
    paper: paperOf.get(r.student_id) ?? null,
    confirmed: r.graded_by != null,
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
  const state = quizState(a, new Date());
  const tz = await viewerTimeZone();
  const when = (d: Date | null) => formatDateTime(d, tz);
  const unconfirmed = attempts.filter((x) => x.grade && !x.confirmed).length;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={a.title}
          description={`${a.games.length ? `Game: ${a.games.map((g) => gameById.get(g)?.name ?? g).join(", ")}` : kindLabel(a.kind)} · ${chapter?.title ?? "Whole course"} · ${audience.length ? audience.map((b) => b.name).join(", ") : "Not published to a batch yet"}`}
        />
        <StatusToggle
          courseId={courseId}
          assessmentId={assessmentId}
          status={a.status as "draft" | "published"}
          batches={batches}
          totalQuestions={wholeQuestions(questions)}
          current={{ batchIds: audience.map((b) => b.id), opensAt: a.opensAt, closesAt: a.closesAt, timeLimitMinutes: a.timeLimitMinutes, questionsPerStudent: a.questionsPerStudent, games: a.games, attemptsAllowed: a.attemptsAllowed }}
          gameOptions={missionGameOptions(qs)}
          gameBlocker={missionBlocker(qs)}
          quizLabel={kindLabel(a.kind)}
        />
      </div>

      <p className="mb-6 text-sm text-muted">
        {state === "draft"
          ? "Draft: students can't see this yet."
          : !a.opensAt && !a.closesAt
            ? "Published with no open or close time: use Change batches or times to set them."
            : `${state === "upcoming" ? "Opens" : "Opened"} ${when(a.opensAt) || "now"} · ${state === "closed" ? "closed" : "closes"} ${when(a.closesAt) || "never"}${a.timeLimitMinutes ? ` · ${a.timeLimitMinutes}-minute limit` : ""}${a.questionsPerStudent ? ` · ${a.questionsPerStudent} random questions per student` : ""}.`}{" "}
        Source lessons:{" "}
        {Object.values(lessonTitles).join(", ") || "—"}.{" "}
        <Link href={`/teach/courses/${courseId}/tests`} className="text-brand-strong hover:underline">All Tests/Assessments</Link>
      </p>

      <DetailsForm
        courseId={courseId}
        assessmentId={assessmentId}
        initial={{ title: a.title as string, kind: a.kind as AssessmentKind }}
        attempts={attempts?.length ?? 0}
      />

      <QuestionList courseId={courseId} assessmentId={assessmentId} questions={qs} lessonTitles={lessonTitles} aiReady={isAiConfigured()} />

      <section className="mt-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="results" className="scroll-mt-24 font-semibold">Results ({attempts?.length ?? 0})</h2>
          <PublishResults
            courseId={courseId}
            assessmentId={assessmentId}
            submitted={attempts.length}
            unconfirmed={unconfirmed}
            closed={state === "closed"}
            releasedForAll={Boolean(a.resultsReleasedAt)}
            batches={audience.map((b) => ({ id: b.id, name: b.name, released: b.releasedAt != null, mine: b.teacherId === user.id }))}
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
              const status = grade
                ? `${t.confirmed ? "Confirmed" : "AI marked, needs your confirmation"}: ${Number(grade.final_score)} / ${Number(grade.final_max)} · ${grade.published_at ? "corrected sheet released" : "corrected sheet not released yet"}`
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
                        {status} · {formatDateTime(t.submitted_at, tz)}
                      </span>
                    </summary>
                    <div className="border-t border-line p-5 space-y-4">
                      <Link
                        href={`/teach/courses/${courseId}/tests/${assessmentId}/attempts/${t.id}`}
                        className="inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand/90 transition"
                      >
                        {grade ? (t.confirmed ? "Change marks" : "Confirm or change marks") : "Mark this attempt"}
                      </Link>
                      <AnswerKey
                        questions={t.paper ? t.paper.flatMap((id) => qs.filter((q) => q.id === id)) : qs}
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
