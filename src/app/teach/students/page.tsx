import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/db";
import { teacherCourses } from "@/lib/data/courses";
import { teacherRoster } from "@/lib/data/roster";
import { mobileForInput, SYLLABUSES } from "@/lib/profile-fields";
import { BatchSelect, NewBatchButton } from "./batch-controls";

export const metadata: Metadata = { title: "Enrolled students" };

const phone = (e164: string | null) => (e164 ? `+91 ${mobileForInput(e164)}` : null);

const chip = (on: boolean) =>
  `rounded-full border px-3 py-1 text-sm font-medium transition-[background-color,border-color,color,scale] duration-200 ease-out active:scale-[0.97] ${
    on ? "border-brand-strong bg-brand-strong text-brand-ink" : "border-line bg-surface text-muted hover:border-brand-strong/40 hover:text-ink"
  }`;

/**
 * Every student in the teacher's own batches, across the courses they teach,
 * filterable by course and batch. Teachers open new batches and move students
 * between their own batches here. Other teachers' students never appear.
 */
export default async function EnrolledStudents({ searchParams }: { searchParams: Promise<{ course?: string; batch?: string }> }) {
  const { course: courseParam, batch: batchParam } = await searchParams;
  const user = await requireRole("teacher");
  const db = getDb();
  const courses = await teacherCourses(db, user.id);
  const rosters = await Promise.all(courses.map(async (c) => ({ course: c, ...(await teacherRoster(db, user.id, c.id)) })));

  const activeCourse = rosters.find((r) => r.course.id === courseParam) ?? null;
  const activeBatch = activeCourse?.batches.find((b) => b.id === batchParam) ?? null;
  const rows = (activeCourse ? [activeCourse] : rosters).flatMap((r) =>
    r.students
      .filter((s) => !activeBatch || s.batchId === activeBatch.id)
      .map((s) => ({ ...s, course: r.course, batches: r.batches, lessons: r.lessons })),
  );
  const total = rosters.reduce((n, r) => n + r.students.length, 0);
  const href = (course?: string, batch?: string) =>
    `/teach/students${course ? `?course=${course}${batch ? `&batch=${batch}` : ""}` : ""}`;

  return (
    <>
      <PageHeader
        title="Enrolled students"
        description="Students in your batches, with their class, school and contact details. Open a batch, or move a student into another of your batches."
      />
      {courses.length === 0 ? (
        <EmptyState title="No courses yet" body="When an admin assigns you to a course, its students in your batches appear here." />
      ) : (
        <>
          <nav aria-label="Filter by course" className="mb-3 flex flex-wrap gap-2">
            <Link href={href()} scroll={false} aria-current={!activeCourse ? "page" : undefined} className={chip(!activeCourse)}>
              All courses <span className="opacity-80">· {total}</span>
            </Link>
            {rosters.map((r) => (
              <Link key={r.course.id} href={href(r.course.id)} scroll={false} aria-current={activeCourse?.course.id === r.course.id ? "page" : undefined} className={chip(activeCourse?.course.id === r.course.id)}>
                {r.course.title} <span className="opacity-80">· {r.students.length}</span>
              </Link>
            ))}
          </nav>
          {activeCourse && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <nav aria-label="Filter by batch" className="flex flex-wrap gap-2">
                {activeCourse.batches.length > 1 && (
                  <Link href={href(activeCourse.course.id)} scroll={false} aria-current={!activeBatch ? "page" : undefined} className={chip(!activeBatch)}>
                    All your batches
                  </Link>
                )}
                {activeCourse.batches.map((b) => (
                  <Link key={b.id} href={href(activeCourse.course.id, b.id)} scroll={false} aria-current={activeBatch?.id === b.id ? "page" : undefined} className={chip(activeBatch?.id === b.id)}>
                    {b.name} <span className="opacity-80">· {b.students} student{b.students === 1 ? "" : "s"}</span>
                  </Link>
                ))}
              </nav>
              <NewBatchButton courseId={activeCourse.course.id} courseTitle={activeCourse.course.title} />
            </div>
          )}
          {!activeCourse && <p className="mb-6 text-sm text-muted">Pick a course to filter by batch or open a new batch.</p>}

          {rows.length === 0 ? (
            <EmptyState
              title={activeCourse?.batches.length === 0 ? "No batch yet" : "No students yet"}
              body={activeCourse?.batches.length === 0 ? "Open a batch for this course; students who enrol join it automatically." : "Students join your batch automatically when they enrol."}
            />
          ) : (
            <div key={`${activeCourse?.course.id ?? "all"}-${activeBatch?.id ?? "all"}`} className="rise-in overflow-x-auto rounded-2xl border border-line bg-surface">
              <table className="w-full text-sm">
                <thead className="border-b border-line bg-line/30 text-left">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Course</th>
                    <th className="px-4 py-3 font-semibold">Batch</th>
                    <th className="px-4 py-3 font-semibold">Class</th>
                    <th className="hidden px-4 py-3 font-semibold md:table-cell">School</th>
                    <th className="px-4 py-3 font-semibold">Mobile</th>
                    <th className="hidden px-4 py-3 font-semibold lg:table-cell">Email</th>
                    <th className="hidden px-4 py-3 font-semibold xl:table-cell">Progress</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((s) => {
                    const syllabus = SYLLABUSES.find((x) => x.value === s.syllabus)?.label;
                    const pct = s.lessons ? Math.round((100 * s.completed) / s.lessons) : null;
                    return (
                      <tr key={`${s.course.id}-${s.id}`} className="transition-colors hover:bg-line/20">
                        <td className="px-4 py-3">
                          <p className="font-medium">{s.name}</p>
                          {(s.waitingDoubts > 0 || s.toGrade > 0) && (
                            <p className="mt-0.5 flex flex-wrap gap-1 text-[11px]">
                              {s.waitingDoubts > 0 && (
                                <Link href={`/teach/doubts?course=${s.course.id}`} className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700 hover:underline">
                                  {s.waitingDoubts} doubt{s.waitingDoubts === 1 ? "" : "s"} waiting
                                </Link>
                              )}
                              {s.toGrade > 0 && (
                                <Link href={`/teach/grading?course=${s.course.id}`} className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand-strong hover:underline">
                                  {s.toGrade} to grade
                                </Link>
                              )}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Link href={`/teach/courses/${s.course.id}`} className="hover:underline">{s.course.title}</Link>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <BatchSelect courseId={s.course.id} studentId={s.id} studentName={s.name} batchId={s.batchId} batches={s.batches} />
                        </td>
                        <td className="px-4 py-3 text-muted">{[s.grade, syllabus].filter(Boolean).join(" · ") || "—"}</td>
                        <td className="hidden px-4 py-3 text-muted md:table-cell">{[s.schoolName, s.city].filter(Boolean).join(", ") || "—"}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted">{phone(s.mobile) ?? "—"}</td>
                        <td className="hidden px-4 py-3 text-muted lg:table-cell">{s.email ?? "—"}</td>
                        <td className="hidden px-4 py-3 tabular-nums text-xs text-muted xl:table-cell">
                          {pct == null ? "No lessons yet" : `${pct}% · ${s.completed} of ${s.lessons} lessons`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">Contact details are private: only a student&apos;s own teacher and the academy see them.</p>
        </>
      )}
    </>
  );
}
