import { ViewTransition } from "react";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { ProgressRing } from "@/components/progress-ring";
import { ButtonLink } from "@/components/ui";
import { ProfileNudge } from "@/components/profile-nudge";
import { requireRole } from "@/lib/auth";
import { catalogueEntry } from "@/lib/content/catalogue";
import { getMyDetails } from "@/lib/profile-details";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

type EnrolledCourse = { id: string; slug: string; title: string; subject: string; class_level: number };
type OpenCourse = { id: string; slug: string; title: string; summary: string; subject: string; qualification_id: string | null };

/** "See more" goes here until the courses and pricing page is built. */
const COURSES_PAGE = "/courses";

export default async function StudentDashboard() {
  const user = await requireRole("student");
  const supabase = await createClient();

  const [{ data: enrolments }, { count: completedCount }, { count: openDoubts }, { data: published }] = await Promise.all([
    supabase
      .from("enrolments")
      .select("course:courses(id, slug, title, subject, class_level)")
      .eq("student_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("lesson_progress")
      .select("lesson_id", { count: "exact", head: true })
      .eq("student_id", user.id)
      .eq("completed", true),
    supabase
      .from("doubts")
      .select("id", { count: "exact", head: true })
      .eq("student_id", user.id)
      .eq("status", "open"),
    // Courses the admin has published (RLS shows students only published ones).
    supabase
      .from("courses")
      .select("id, slug, title, summary, subject, qualification_id")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  const courses = (enrolments ?? [])
    .map((e) => (Array.isArray(e.course) ? e.course[0] : e.course) as EnrolledCourse | null)
    .filter((c): c is EnrolledCourse => Boolean(c));

  // Progress per enrolled course: lessons completed out of lessons in the course.
  const courseIds = courses.map((c) => c.id);
  const [{ data: lessonRows }, { data: doneRows }] = courseIds.length
    ? await Promise.all([
        supabase.from("lessons").select("id, course_id").in("course_id", courseIds),
        supabase.from("lesson_progress").select("lesson_id").eq("student_id", user.id).eq("completed", true),
      ])
    : [{ data: [] }, { data: [] }];
  const done = new Set((doneRows ?? []).map((r) => r.lesson_id as string));
  const progress = new Map<string, { total: number; done: number }>();
  for (const l of lessonRows ?? []) {
    const p = progress.get(l.course_id as string) ?? { total: 0, done: 0 };
    p.total++;
    if (done.has(l.id as string)) p.done++;
    progress.set(l.course_id as string, p);
  }
  const totals = [...progress.values()].reduce((a, p) => ({ total: a.total + p.total, done: a.done + p.done }), { total: 0, done: 0 });
  const overall = totals.total ? totals.done / totals.total : 0;
  const mine = new Set(courses.map((c) => c.id));
  // Every published course; ones the student is enrolled in are marked.
  const explore = ((published ?? []) as OpenCourse[]).slice(0, 6);

  return (
    <>
      <PageHeader title={`Hi, ${user.fullName.split(" ")[0]}`} description="Pick up where you left off." />
      {!(await getMyDetails(user.id, user.fullName, true)).complete && <ProfileNudge href="/learn/profile" />}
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

      <h2 className="mt-10 mb-4 text-xl font-semibold">My courses</h2>
      {courses.length === 0 ? (
        <EmptyState
          title="No courses yet"
          body="Browse courses for your class and board, watch a free preview, and enrol when you're ready."
          action={<ButtonLink href="/courses">Browse courses</ButtonLink>}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c, i) => {
            const p = progress.get(c.id);
            const ratio = p?.total ? p.done / p.total : 0;
            return (
              <li key={c.id} className="rise-in" style={{ "--i": i + 3 } as React.CSSProperties}>
                <Link
                  href={`/learn/courses/${c.slug}`}
                  className="lift group flex items-center gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-strong/40"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-brand-strong">
                      Class {c.class_level} · {c.subject}
                    </p>
                    <ViewTransition name={`course-${c.slug}`} share="morph" default="none">
                      <p className="mt-1 w-fit font-semibold">{c.title}</p>
                    </ViewTransition>
                    <p className="mt-2 text-xs text-muted">
                      {p?.total ? `${p.done} of ${p.total} lessons` : "Lessons coming soon"}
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
              const q = c.qualification_id ? catalogueEntry(c.qualification_id) : undefined;
              const enrolled = mine.has(c.id);
              return (
                <li key={c.id} className="rise-in" style={{ "--i": i + 4 } as React.CSSProperties}>
                  <Link
                    href={`/learn/explore/${c.slug}`}
                    className="lift group flex h-full flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-strong/40"
                  >
                    <p className="flex items-center justify-between gap-2 text-xs font-semibold text-brand-strong">
                      {q?.shortName ?? c.subject}
                      {enrolled && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-brand-strong">Enrolled</span>}
                    </p>
                    <ViewTransition name={`explore-${c.slug}`} share="morph" default="none">
                      <p className="mt-1 w-fit font-semibold">{c.title}</p>
                    </ViewTransition>
                    {c.summary && <p className="mt-2 line-clamp-3 text-sm text-muted">{c.summary}</p>}
                    <span className="mt-auto pt-4 text-sm font-semibold text-brand-strong">
                      View details{" "}
                      <span aria-hidden className="inline-block transition-transform duration-[var(--dur-ui)] group-hover:translate-x-1">
                        →
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
