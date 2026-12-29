import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, asc, count, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { getDb, t as T } from "@/db";
import { teacherCourseIds } from "@/lib/data/courses";
import { taughtBy } from "@/lib/data/roster";
import { GradeForm } from "./grade-form";
import { When } from "@/components/when";
import { HistoryTab, type HistorySearch } from "./history";
import { BatchConfirm } from "./batch-confirm";
import { formatDateTime } from "@/lib/dates";
import { viewerTimeZone } from "@/lib/viewer-tz";
import { kindLabel } from "@/lib/assessment-kinds";

export const metadata: Metadata = { title: "Grading queue" };

export default async function GradingQueue({ searchParams }: { searchParams: Promise<{ course?: string; tab?: string } & HistorySearch> }) {
  const [user, q] = await Promise.all([requireRole("teacher"), searchParams]);
  const { course } = q;
  const db = getDb();
  const history = q.tab === "history";
  const allCourseIds = await teacherCourseIds(db, user.id);
  // ?course= narrows the queue to one of the teacher's courses (from its course page).
  const courseIds = course && allCourseIds.includes(course) ? [course] : allCourseIds;
  const filtered = courseIds.length === 1 && allCourseIds.length > 1;
  const studentProfile = alias(T.profiles, "student_profile");

  // Only this teacher's own students (their batches): ungraded assignment submissions, and every
  // quiz/test attempt the teacher hasn't confirmed yet, AI-marked ones included (results reach
  // students only after the teacher confirms them).
  const [subRows, attemptRows] = courseIds.length
    ? await Promise.all([
        db
          .select({
            id: T.submissions.id,
            file_path: T.submissions.filePath,
            submitted_at: T.submissions.submittedAt,
            marks: T.submissions.marks,
            feedback: T.submissions.feedback,
            student_name: studentProfile.fullName,
            assignment_id: T.assignments.id,
            instructions: T.assignments.instructions,
            max_marks: T.assignments.maxMarks,
            lesson_title: T.lessons.title,
            course_id: T.lessons.courseId,
            course_title: T.courses.title,
          })
          .from(T.submissions)
          .innerJoin(T.assignments, eq(T.assignments.id, T.submissions.assignmentId))
          .innerJoin(T.lessons, eq(T.lessons.id, T.assignments.lessonId))
          .innerJoin(T.courses, eq(T.courses.id, T.lessons.courseId))
          .innerJoin(studentProfile, eq(studentProfile.id, T.submissions.studentId))
          .where(and(isNull(T.submissions.gradedAt), inArray(T.lessons.courseId, courseIds), taughtBy(db, user.id, T.submissions.studentId, T.lessons.courseId)))
          .orderBy(asc(T.submissions.submittedAt)),
        db
          .select({
            id: T.assessmentAttempts.id,
            submitted_at: T.assessmentAttempts.submittedAt,
            score: T.assessmentAttempts.score,
            max_score: T.assessmentAttempts.maxScore,
            a_id: T.assessments.id,
            a_title: T.assessments.title,
            a_kind: T.assessments.kind,
            a_closes: T.assessments.closesAt,
            course_id: T.assessments.courseId,
            batch_id: T.batches.id,
            course_title: T.courses.title,
            batch_name: T.batches.name,
            student_name: studentProfile.fullName,
            published_at: T.attemptGrades.publishedAt,
            final_score: T.attemptGrades.finalScore,
            final_max: T.attemptGrades.finalMax,
            review_status: T.attemptAiReviews.status,
            review_summary: T.attemptAiReviews.summary,
          })
          .from(T.assessmentAttempts)
          .innerJoin(T.assessments, eq(T.assessments.id, T.assessmentAttempts.assessmentId))
          .innerJoin(T.courses, eq(T.courses.id, T.assessments.courseId))
          .leftJoin(T.enrolments, and(eq(T.enrolments.studentId, T.assessmentAttempts.studentId), eq(T.enrolments.courseId, T.assessments.courseId)))
          .leftJoin(T.batches, eq(T.batches.id, T.enrolments.batchId))
          .innerJoin(studentProfile, eq(studentProfile.id, T.assessmentAttempts.studentId))
          .leftJoin(T.attemptGrades, eq(T.attemptGrades.attemptId, T.assessmentAttempts.id))
          .leftJoin(T.attemptAiReviews, eq(T.attemptAiReviews.attemptId, T.assessmentAttempts.id))
          .where(and(inArray(T.assessments.courseId, courseIds), isNull(T.attemptGrades.gradedBy), taughtBy(db, user.id, T.assessmentAttempts.studentId, T.assessments.courseId)))
          .orderBy(asc(T.assessmentAttempts.submittedAt)),
      ])
    : [[], []];
  const fileCounts = attemptRows.length
    ? await db
        .select({ id: T.assessmentAttemptFiles.attemptId, n: count() })
        .from(T.assessmentAttemptFiles)
        .where(inArray(T.assessmentAttemptFiles.attemptId, attemptRows.map((r) => r.id)))
        .groupBy(T.assessmentAttemptFiles.attemptId)
    : [];
  const pagesBy = new Map(fileCounts.map((f) => [f.id, f.n]));

  const toMark = attemptRows.map((r) => ({
    id: r.id,
    submitted_at: r.submitted_at.toISOString(),
    score: r.score,
    max_score: r.max_score,
    assessment: { id: r.a_id, title: r.a_title, kind: r.a_kind, course_id: r.course_id, course: { title: r.course_title }, batch: r.batch_name ? { name: r.batch_name } : null },
    student: { profile: { full_name: r.student_name } },
    assessment_attempt_files: [{ count: pagesBy.get(r.id) ?? 0 }],
    ai: r.final_max != null ? { score: Number(r.final_score), max: Number(r.final_max) } : r.score != null && r.max_score ? { score: Number(r.score), max: Number(r.max_score) } : null,
    feedback: r.review_summary,
    review: r.review_status ? { status: r.review_status } : null,
  }));
  const mine = subRows.map((r) => ({
    id: r.id,
    file_path: r.file_path,
    submitted_at: r.submitted_at.toISOString(),
    marks: r.marks,
    feedback: r.feedback,
    student: { profile: { full_name: r.student_name } },
    assignment: { id: r.assignment_id, instructions: r.instructions, max_marks: r.max_marks, lesson: { title: r.lesson_title, course_id: r.course_id, courses: { title: r.course_title } } },
  }));
  const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));
  type AttemptAssessment = { id: string; title: string; kind: string; course_id: string; course: unknown; batch: unknown };

  const pending = toMark.length + mine.length;

  // Confirm a whole batch at once: one panel per test and batch with attempts in the queue.
  const tz = await viewerTimeZone();
  const groups = new Map<string, { courseId: string; assessmentId: string; batchId: string; title: string; batchName: string; ready: number; waiting: number; closes: string | null }>();
  attemptRows.forEach((r, i) => {
    if (!r.batch_id) return;
    const key = `${r.a_id}:${r.batch_id}`;
    const g = groups.get(key) ?? {
      courseId: r.course_id,
      assessmentId: r.a_id,
      batchId: r.batch_id,
      title: `${r.a_title} (${kindLabel(r.a_kind)})`,
      batchName: r.batch_name ?? "Batch",
      ready: 0,
      waiting: 0,
      closes: r.a_closes ? formatDateTime(r.a_closes, tz) : null,
    };
    if (toMark[i].ai) g.ready++;
    else g.waiting++;
    groups.set(key, g);
  });
  const batchPanels = [...groups.values()].filter((g) => g.ready > 0);
  const tabHref = (tab: "pending" | "history") => {
    const p = new URLSearchParams();
    if (course) p.set("course", course);
    if (tab === "history") p.set("tab", "history");
    const qs = p.toString();
    return `/teach/grading${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Grading queue"
        description={
          history
            ? "Everything you've marked and confirmed, with the AI's mark, your changes and whether students can see the result."
            : `${toMark.length} Tests/Assessments attempt${toMark.length === 1 ? "" : "s"} to confirm · ${mine.length} ungraded assignment${mine.length === 1 ? "" : "s"} from your students`
        }
      />
      <nav aria-label="Grading queue" className="mb-6 flex gap-1 rounded-full border border-line bg-surface p-1 text-sm font-semibold w-fit">
        {(["pending", "history"] as const).map((tab) => {
          const on = (tab === "history") === history;
          return (
            <Link
              key={tab}
              href={tabHref(tab)}
              aria-current={on ? "page" : undefined}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 transition-[background-color,color,scale] duration-[var(--dur-ui)] active:scale-[0.97] ${on ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
            >
              {tab === "pending" ? "Pending" : "History"}
              {tab === "pending" && pending > 0 && (
                <span className={`rounded-full px-1.5 text-xs tabular-nums ${on ? "bg-bg/20" : "bg-brand/10 text-brand-strong"}`}>{pending}</span>
              )}
            </Link>
          );
        })}
      </nav>
      {filtered && !history && (
        <p className="-mt-3 mb-6 text-sm">
          <Link href="/teach/grading" className="font-semibold text-brand-strong hover:underline">Show all my courses</Link>
        </p>
      )}
      {history ? (
        <HistoryTab teacherId={user.id} search={q} />
      ) : (
      <>

      <h2 className="mb-3 font-semibold">Tests/Assessments to mark</h2>
      {batchPanels.length > 0 && (
        <section aria-label="Confirm a whole batch" className="mb-4 space-y-3">
          <p className="text-sm text-muted">Confirm a whole batch at once, or open one student below to check or change their marks.</p>
          {batchPanels.map((g) => (
            <BatchConfirm key={`${g.assessmentId}:${g.batchId}`} {...g} />
          ))}
        </section>
      )}
      {toMark.length === 0 ? (
        <p className="mb-10 text-sm text-muted">No Tests/Assessments attempts waiting for you to confirm.</p>
      ) : (
        <ul className="mb-10 divide-y divide-line rounded-2xl border border-line bg-surface">
          {toMark.map((t) => {
            const a = one(t.assessment as AttemptAssessment | AttemptAssessment[] | null)!;
            const course = one(a.course as { title: string } | { title: string }[] | null);
            const batch = one(a.batch as { name: string } | { name: string }[] | null);
            const student = one(t.student as { profile: unknown } | { profile: unknown }[] | null);
            const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
            const pages = one(t.assessment_attempt_files as { count: number }[] | null)?.count ?? 0;
            const review = one(t.review as { status: string } | { status: string }[] | null);
            const state = t.ai
              ? "Confirm or change →"
              : review?.status === "running" || review?.status === "pending"
                ? "AI marking… →"
                : "Mark →";
            return (
              <li key={t.id}>
                <Link
                  href={`/teach/courses/${a.course_id}/tests/${a.id}/attempts/${t.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-line/30"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{profile?.full_name || "Student"}</p>
                    <p className="text-xs text-muted">
                      {course?.title ?? "Course"} › {a.title} · {batch?.name ?? "No batch yet"} · submitted{" "}
                      <When date={t.submitted_at} />
                      {pages > 0 ? ` · ${pages} handwritten page${pages === 1 ? "" : "s"}` : ""}
                    </p>
                    {t.ai && (
                      <p className="mt-1 text-sm">
                        <span className="font-semibold tabular-nums">AI score {t.ai.score} / {t.ai.max}</span>
                        {t.feedback && <span className="text-muted"> · {t.feedback}</span>}
                      </p>
                    )}
                  </div>
                  <span className="text-sm font-semibold text-brand-strong">{state}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mb-3 font-semibold">Assignments</h2>
      {mine.length === 0 ? (
        <EmptyState title="All caught up!" body="No submissions waiting for a grade." />
      ) : (
        <ul className="space-y-4">
          {mine.map((s) => {
            const asgn = (Array.isArray(s.assignment) ? s.assignment[0] : s.assignment) as {
              id: string; instructions: string; max_marks: number;
              lesson: { title: string; courses: { title: string } | { title: string }[] | null } | null | { title: string; courses: { title: string } | { title: string }[] | null }[];
            } | null;
            const lesson = asgn ? (Array.isArray(asgn.lesson) ? asgn.lesson[0] : asgn.lesson) : null;
            const course = lesson ? (Array.isArray(lesson.courses) ? lesson.courses[0] : lesson.courses) as { title: string } | null : null;
            const student = (Array.isArray(s.student) ? s.student[0] : s.student) as { profile: { full_name: string }[] | { full_name: string } | null } | null;
            const profile = student?.profile ? (Array.isArray(student.profile) ? student.profile[0] : student.profile) as { full_name: string } : null;

            return (
              <li key={s.id} className="rounded-2xl border border-line bg-surface p-5 space-y-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted">{course?.title ?? "Course"} › {lesson?.title ?? "Assignment"}</p>
                    <p className="font-semibold">{profile?.full_name ?? "Student"}</p>
                    <p className="text-xs text-muted">Submitted <When date={s.submitted_at} /></p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium">Max: {asgn?.max_marks ?? "?"} marks</p>
                    <a
                      href={`/api/submissions/${s.id}/download`}
                      className="text-xs text-brand-strong hover:underline"
                    >
                      Download submission
                    </a>
                  </div>
                </div>
                {asgn?.instructions && (
                  <p className="text-sm text-muted line-clamp-2">{asgn.instructions}</p>
                )}
                <GradeForm submissionId={s.id} maxMarks={asgn?.max_marks ?? 10} />
              </li>
            );
          })}
        </ul>
      )}
      </>
      )}
    </>
  );
}
