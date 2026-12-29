import { ViewTransition } from "react";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { ProgressRing } from "@/components/progress-ring";
import { ButtonLink } from "@/components/ui";
import { ProfileNudge } from "@/components/profile-nudge";
import { requireRole } from "@/lib/auth";
import { getCatalogue } from "@/lib/programmes";
import { courseContext } from "@/lib/course-label";
import { getMyDetails } from "@/lib/profile-details";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { ExploreCard } from "./explore/course-card";
import { EnrolledNotice } from "./courses/enrolled-notice";
import { newResourcesByCourse } from "@/lib/data/badges";
import { ArenaPortalCard } from "@/components/arena/portal-card";
import { ReviewForm } from "@/components/review-form";
import { myCourseReviews } from "@/lib/data/reviews";

export const metadata: Metadata = { title: "Dashboard" };

type EnrolledCourse = { id: string; slug: string; title: string; subject: string; offeringId: string | null; level: string | null; batch: string | null };
type OpenCourse = { id: string; slug: string; title: string; summary: string; subject: string; offeringId: string | null; level: string | null };

/** "See more" and "Browse courses": the public courses pages, where a signed-in student enrols in one click. */
const COURSES_PAGE = "/courses";

export default async function StudentDashboard({ searchParams }: { searchParams: Promise<{ enrolled?: string }> }) {
  const user = await requireRole("student");
  const { enrolled } = await searchParams;
  const db = getDb();
  const C = t.courses;

  // Only this student's own rows; published courses only (canReadCourse).
  const [courses, [completed], [open], published] = await Promise.all([
    db
      .select({ id: C.id, slug: C.slug, title: C.title, subject: C.subject, offeringId: C.offeringId, level: C.level, batch: t.batches.name })
      .from(t.enrolments)
      .innerJoin(C, eq(C.id, t.enrolments.courseId))
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .where(eq(t.enrolments.studentId, user.id))
      .orderBy(desc(t.enrolments.createdAt)) as Promise<EnrolledCourse[]>,
    db
      .select({ n: count() })
      .from(t.lessonProgress)
      .where(and(eq(t.lessonProgress.studentId, user.id), eq(t.lessonProgress.completed, true))),
    db
      .select({ n: count() })
      .from(t.doubts)
      .where(and(eq(t.doubts.studentId, user.id), eq(t.doubts.status, "open"))),
    db
      .select({ id: C.id, slug: C.slug, title: C.title, summary: C.summary, subject: C.subject, offeringId: C.offeringId, level: C.level })
      .from(C)
      .where(eq(C.status, "published"))
      .orderBy(desc(C.createdAt))
      .limit(12),
  ]);
  const cat = await getCatalogue();
  const completedCount = completed?.n ?? 0;
  const openDoubts = open?.n ?? 0;

  // Progress per enrolled course: lessons completed out of lessons in the course.
  const courseIds = courses.map((c) => c.id);
  const [lessonRows, doneRows] = courseIds.length
    ? await Promise.all([
        db.select({ id: t.lessons.id, course_id: t.lessons.courseId }).from(t.lessons).where(inArray(t.lessons.courseId, courseIds)),
        db
          .select({ lesson_id: t.lessonProgress.lessonId })
          .from(t.lessonProgress)
          .where(and(eq(t.lessonProgress.studentId, user.id), eq(t.lessonProgress.completed, true))),
      ])
    : [[], []];
  const done = new Set(doneRows.map((r) => r.lesson_id));
  const progress = new Map<string, { total: number; done: number }>();
  for (const l of lessonRows) {
    const p = progress.get(l.course_id) ?? { total: 0, done: 0 };
    p.total++;
    if (done.has(l.id)) p.done++;
    progress.set(l.course_id, p);
  }
  const totals = [...progress.values()].reduce((a, p) => ({ total: a.total + p.total, done: a.done + p.done }), { total: 0, done: 0 });
  const overall = totals.total ? totals.done / totals.total : 0;
  const mine = new Set(courses.map((c) => c.id));
  const fresh = await newResourcesByCourse(db, user.id, courseIds);
  // Every published course; ones the student is enrolled in are marked.
  const explore = (published as OpenCourse[]).slice(0, 6);
  const joined = enrolled ? courses.find((c) => c.slug === enrolled) : undefined;
  const reviews = courses.length ? await myCourseReviews(db, user.id) : [];

  return (
    <>
      <PageHeader title={`Hi, ${user.fullName.split(" ")[0]}`} description="Pick up where you left off." />
      {joined && <EnrolledNotice title={joined.title} slug={joined.slug} />}
      {!(await getMyDetails(user.id, user.fullName)).complete && <ProfileNudge href="/learn/profile" />}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Courses" value={courses.length} index={0} />
        <StatCard
          label="Lessons completed"
          value={completedCount ?? 0}
          index={1}
          note={totals.total ? `of ${totals.total} in your courses` : undefined}
          visual={totals.total ? <ProgressRing value={overall} label={`${Math.round(overall * 100)}% of your lessons completed`} delay={250} /> : undefined}
        />
        <StatCard label="Open doubts" value={openDoubts ?? 0} index={2} />
      </div>

      <ArenaPortalCard />

      <h2 className="mt-10 mb-4 text-xl font-semibold">Your courses</h2>
      {courses.length === 0 ? (
        <EmptyState
          title="No courses yet"
          body="Browse courses for your class and board, watch a free preview, and enrol when you're ready."
          action={<ButtonLink href={COURSES_PAGE}>Browse courses</ButtonLink>}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c, i) => {
            const p = progress.get(c.id);
            const ratio = p?.total ? p.done / p.total : 0;
            return (
              <li key={c.id} className={`rise-in${joined?.id === c.id ? " rounded-2xl ring-2 ring-success/50" : ""}`} style={{ "--i": i + 3 } as React.CSSProperties}>
                <Link
                  href={`/learn/courses/${c.slug}`}
                  data-cursor-label="Open"
                  className="lift group flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-strong/40"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-brand-strong">
                      {courseContext(cat, c) || c.subject}
                      {fresh.get(c.id) ? (
                        <span className="rounded-full bg-coral/25 px-1.5 font-semibold text-ink tabular-nums">
                          {fresh.get(c.id)} new resource{fresh.get(c.id) === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </p>
                    <ViewTransition name={`course-${c.slug}`} share="morph" default="none">
                      <p className="mt-1 w-fit font-semibold">{c.title}</p>
                    </ViewTransition>
                    <p className="mt-2 text-xs text-muted">
                      {p?.total ? `${p.done} of ${p.total} lessons done` : "Lessons coming soon"}
                      {c.batch && <> · {c.batch}</>}
                      <span aria-hidden className="ml-1 inline-block transition-transform duration-[var(--dur-ui)] group-hover:translate-x-1">
                        →
                      </span>
                    </p>
                  </div>
                  {p?.total ? <ProgressRing value={ratio} label={`${Math.round(ratio * 100)}% complete`} delay={300 + i * 80} /> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {reviews.length > 0 && (
        <section className="mt-10" aria-labelledby="review-heading">
          <h2 id="review-heading" className="text-xl font-semibold">
            Review your courses
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">Your review appears on our website once an admin has checked it.</p>
          <ul className="grid gap-4 lg:grid-cols-2">
            {reviews.map((r) => (
              <li key={r.courseId} className="rounded-2xl border border-line bg-surface p-5">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {r.label}
                  {r.review && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        r.review.status === "approved" ? "bg-success/15 text-success" : r.review.status === "rejected" ? "bg-line text-muted" : "bg-accent/30 text-ink"
                      }`}
                    >
                      {r.review.status === "approved" ? "On the website" : r.review.status === "rejected" ? "Not published" : "Waiting for approval"}
                    </span>
                  )}
                </p>
                {r.toGo > 0 ? (
                  <p className="mt-2 text-sm text-muted">
                    {r.total === 0
                      ? "You can review this course once its lessons are added."
                      : `Finish ${r.toGo} more lesson${r.toGo === 1 ? "" : "s"} (${r.done} of ${r.total} done) to review this course.`}
                  </p>
                ) : (
                  <details className="group mt-2" open={!r.review}>
                    <summary className="cursor-pointer text-sm font-semibold text-brand-strong">{r.review ? "Edit your review" : "Write a review"}</summary>
                    <div className="mt-3">
                      <ReviewForm courseId={r.courseId} label={r.label} initial={r.review} />
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {explore.length > 0 && (
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-xl font-semibold">Explore courses</h2>
            <Link href={COURSES_PAGE} className="text-sm font-semibold text-brand-strong hover:underline">
              See more <span aria-hidden>→</span>
            </Link>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {explore.map((c, i) => {
              const label = courseContext(cat, c) || c.subject;
              return <ExploreCard key={c.id} course={{ ...c, summary: c.summary ?? "", label }} enrolled={mine.has(c.id)} index={i + 4} />;
            })}
          </ul>
        </section>
      )}
    </>
  );
}
