import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, t } from "@/db";
import { studentAssessmentOverview } from "@/lib/data/assessments";
import { kindLabel } from "@/lib/assessment-kinds";
import { gameById } from "@/lib/arena/games";

export const metadata: Metadata = { title: "Assignments" };

type Overview = Awaited<ReturnType<typeof studentAssessmentOverview>>[number];
/** Open and not done first, then upcoming, then submitted and graded. */
const rank = (p: Overview) => (!p.submittedAt && p.state === "open" ? 0 : !p.submittedAt && p.state === "upcoming" ? 1 : p.submittedAt && !p.grade ? 2 : 3);
const when = (d: Date | null) => (d ? d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

const DESCRIPTION = "Quizzes, tests, assessments and assignments from your teachers, with your grades and feedback.";

export default async function AssignmentsPage() {
  const user = await requireRole("student");
  const db = getDb();
  const papers = (await studentAssessmentOverview(db, user.id)).sort((a, b) => rank(a) - rank(b));
  const graded = papers.filter((p) => p.grade);
  const average = graded.length ? Math.round((graded.reduce((n, p) => n + (p.grade!.max ? p.grade!.score / p.grade!.max : 0), 0) / graded.length) * 100) : null;
  const paperList = <PaperList papers={papers} average={average} />;

  // Enrolled course ids
  const enrolments = await db.select({ course_id: t.enrolments.courseId }).from(t.enrolments).where(eq(t.enrolments.studentId, user.id));
  const courseIds = enrolments.map((e) => e.course_id);

  if (courseIds.length === 0) {
    return (
      <>
        <PageHeader title="Assignments" description={DESCRIPTION} />
        {paperList}
        {papers.length === 0 && <EmptyState title="No assignments yet" body="Quizzes, tests and assignments appear here once you're enrolled in a course and your teacher shares them." />}
      </>
    );
  }

  // Lessons in enrolled courses
  const lessonRows = (
    await db
      .select({ id: t.lessons.id, title: t.lessons.title, course_id: t.lessons.courseId, slug: t.courses.slug, course_title: t.courses.title })
      .from(t.lessons)
      .innerJoin(t.courses, eq(t.courses.id, t.lessons.courseId))
      .where(and(inArray(t.lessons.courseId, courseIds), eq(t.lessons.kind, "assignment")))
  ).map((l) => ({ ...l, courses: { slug: l.slug, title: l.course_title } }));
  const lessonIds = lessonRows.map((l) => l.id);

  if (lessonIds.length === 0) {
    return (
      <>
        <PageHeader title="Assignments" description={DESCRIPTION} />
        {paperList}
        {papers.length === 0 && <EmptyState title="No assignments yet" body="Quizzes, tests and assignments appear here when your teacher shares them." />}
      </>
    );
  }

  const [assignmentRows, submissions] = await Promise.all([
    db
      .select({ id: t.assignments.id, instructions: t.assignments.instructions, max_marks: t.assignments.maxMarks, due_at: t.assignments.dueAt, lesson_id: t.assignments.lessonId })
      .from(t.assignments)
      .where(inArray(t.assignments.lessonId, lessonIds))
      .orderBy(sql`${t.assignments.dueAt} is null`, asc(t.assignments.dueAt)),
    db
      .select({ assignment_id: t.submissions.assignmentId, marks: t.submissions.marks, feedback: t.submissions.feedback, submitted_at: t.submissions.submittedAt })
      .from(t.submissions)
      .where(eq(t.submissions.studentId, user.id)),
  ]);
  const assignments = assignmentRows.map((a) => ({ ...a, due_at: a.due_at?.toISOString() ?? null }));
  const subMap = new Map(submissions.map((s) => [s.assignment_id, s]));

  const lessonMap = new Map(lessonRows.map((l) => [l.id, l]));

  return (
    <>
      <PageHeader title="Assignments" description={DESCRIPTION} />
        {paperList}
      {!assignments || assignments.length === 0 ? (
        papers.length === 0 && <EmptyState title="No assignments yet" body="Quizzes, tests and assignments appear here when your teacher shares them." />
      ) : (
        <section className="mt-10">
        <h2 className="mb-3 text-lg font-semibold">Lesson assignments</h2>
        <ul className="space-y-4">
          {assignments.map((a) => {
            const lesson = lessonMap.get(a.lesson_id);
            const course = lesson?.courses ?? null;
            const sub = subMap.get(a.id);
            const isOverdue = !sub && a.due_at && new Date(a.due_at) < new Date();

            return (
              <li key={a.id} className="rounded-2xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted">{course?.title ?? "Course"}</p>
                    <p className="font-semibold">{lesson?.title ?? "Assignment"}</p>
                    <p className="mt-1 text-sm text-muted line-clamp-2">{a.instructions}</p>
                  </div>
                  <div className="text-right shrink-0">
                    {sub ? (
                      <span className="text-xs font-semibold text-brand-strong">
                        Submitted{sub.marks != null ? ` · ${sub.marks} of ${a.max_marks} marks` : ""}
                      </span>
                    ) : (
                      <span className={`text-xs font-semibold ${isOverdue ? "text-red-600" : "text-amber-600"}`}>
                        {isOverdue ? "Overdue" : "Pending"}
                      </span>
                    )}
                    {a.due_at && (
                      <p className="text-xs text-muted mt-0.5">Due {new Date(a.due_at).toLocaleDateString()}</p>
                    )}
                  </div>
                </div>
                {sub?.feedback && (
                  <div className="mt-3 rounded-xl bg-brand/5 px-4 py-3 text-sm">
                    <span className="font-semibold text-brand-strong">Teacher feedback: </span>
                    {sub.feedback}
                  </div>
                )}
                {!sub && course && lesson && (
                  <div className="mt-3">
                    <Link
                      href={`/learn/courses/${course.slug}/lessons/${lesson.id}`}
                      className="text-sm font-semibold text-brand-strong hover:underline"
                    >
                      Go to lesson →
                    </Link>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        </section>
      )}
    </>
  );
}

type Paper = Awaited<ReturnType<typeof studentAssessmentOverview>>[number];

/** Shared quizzes, tests and assessments: take them, then see the grade and feedback here. */
function PaperList({ papers, average }: { papers: Paper[]; average: number | null }) {
  if (papers.length === 0) return null;
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Quizzes, tests &amp; assessments</h2>
        {average != null && <p className="text-sm text-muted">Average grade <span className="font-semibold text-ink tabular-nums">{average}%</span></p>}
      </div>
      <ul className="space-y-3">
        {papers.map((p, i) => {
          const game = p.games.length ? gameById.get(p.games[0]) : null;
          // A mission is played in Brain Arena; its grade and feedback still show here.
          const href = game && !p.submittedAt ? `/arena/missions` : `/learn/courses/${p.course.slug}/assessments/${p.id}`;
          return (
            <li key={p.id} className="rise-in rounded-2xl border border-line bg-surface p-5" style={{ "--i": Math.min(i, 10) } as React.CSSProperties}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-muted">
                    <Link href={`/learn/courses/${p.course.slug}`} className="hover:text-ink hover:underline">{p.course.title}</Link>
                    {p.chapter && <> · {p.chapter}</>} · {game ? `Game: ${p.games.map((g) => gameById.get(g)?.name ?? g).join(", ")}` : kindLabel(p.kind)}
                  </p>
                  <Link href={href} className="mt-0.5 block font-semibold hover:underline">{p.title}</Link>
                </div>
                <div className="shrink-0 text-right">
                  {p.grade ? (
                    <>
                      <p className="text-lg font-semibold tabular-nums text-brand-strong">
                        {p.grade.score} <span className="text-sm font-normal text-muted">of {p.grade.max}</span>
                      </p>
                      <p className="text-xs text-muted">{p.grade.byTeacher ? "Checked by your teacher" : "Marked by AI"}</p>
                      {!p.grade.released && (
                        <p className="text-xs text-muted">{p.closesAt && p.state !== "closed" ? `Corrected sheet after ${when(p.closesAt)}` : "Corrected sheet soon"}</p>
                      )}
                    </>
                  ) : p.submittedAt ? (
                    <>
                      <span className="text-xs font-semibold text-amber-600">Submitted</span>
                      <p className="text-xs text-muted">Being marked</p>
                    </>
                  ) : p.state === "upcoming" ? (
                    <span className="text-xs font-semibold text-muted">Opens {when(p.opensAt)}</span>
                  ) : p.state === "closed" ? (
                    <span className="text-xs font-semibold text-muted">Closed · not submitted</span>
                  ) : (
                    <>
                      {game ? (
                        <Link prefetch={false} href={`/arena/mission/${p.id}?game=${game.id}`} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-ink transition-[scale] duration-[var(--dur-ui)] active:scale-95">
                          Play in Brain Arena
                        </Link>
                      ) : (
                        <Link href={href} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white transition-[scale] duration-[var(--dur-ui)] active:scale-95">
                          Start {kindLabel(p.kind).toLowerCase()}
                        </Link>
                      )}
                      <p className="mt-1.5 text-xs text-muted">
                        {p.closesAt ? `Closes ${when(p.closesAt)}` : "Open"}
                        {p.timeLimitMinutes ? ` · ${p.timeLimitMinutes} min` : ""}
                      </p>
                    </>
                  )}
                </div>
              </div>
              {p.grade?.comment && (
                <div className="mt-3 rounded-xl bg-brand/5 px-4 py-3 text-sm">
                  <span className="font-semibold text-brand-strong">Teacher&apos;s comment: </span>
                  {p.grade.comment}
                </div>
              )}
              {p.grade?.released && (
                <Link href={href} className="mt-3 inline-block text-sm font-semibold text-brand-strong hover:underline">
                  See your corrected sheet <span aria-hidden>→</span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
