import type { Metadata } from "next";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { desc, eq } from "drizzle-orm";
import { getDb, t } from "@/db";

export const metadata: Metadata = { title: "Grades" };

export default async function GradesPage() {
  const user = await requireRole("student");
  // Only their own submissions.
  const rows = await getDb()
    .select({
      id: t.submissions.id,
      marks: t.submissions.marks,
      feedback: t.submissions.feedback,
      submitted_at: t.submissions.submittedAt,
      max_marks: t.assignments.maxMarks,
      lesson_title: t.lessons.title,
      course_slug: t.courses.slug,
      course_title: t.courses.title,
    })
    .from(t.submissions)
    .innerJoin(t.assignments, eq(t.assignments.id, t.submissions.assignmentId))
    .innerJoin(t.lessons, eq(t.lessons.id, t.assignments.lessonId))
    .innerJoin(t.courses, eq(t.courses.id, t.lessons.courseId))
    .where(eq(t.submissions.studentId, user.id))
    .orderBy(desc(t.submissions.submittedAt));
  const submissions = rows.map((r) => ({
    ...r,
    submitted_at: r.submitted_at.toISOString(),
    assignment: { max_marks: r.max_marks, lesson: { title: r.lesson_title, courses: { slug: r.course_slug, title: r.course_title } } },
  }));

  const gradedSubs = (submissions ?? []).filter((s) => s.marks != null);
  const assignAvg =
    gradedSubs.length > 0
      ? Math.round(
          gradedSubs.reduce((s, sub) => {
            const asgn = Array.isArray(sub.assignment) ? sub.assignment[0] : sub.assignment;
            return s + (asgn && asgn.max_marks > 0 ? (sub.marks! / asgn.max_marks) * 100 : 0);
          }, 0) / gradedSubs.length
        )
      : null;

  const getLesson = (obj: { lesson?: unknown } | null | undefined) => {
    if (!obj) return null;
    const l = Array.isArray(obj.lesson) ? obj.lesson[0] : (obj.lesson as { title: string; courses: unknown } | null);
    return l ?? null;
  };
  const getCourse = (lesson: { courses?: unknown } | null) => {
    if (!lesson) return null;
    return (Array.isArray(lesson.courses) ? lesson.courses[0] : lesson.courses) as { title: string } | null;
  };

  return (
    <>
      <PageHeader title="Grades" description="Your assignment marks." />

      <div className="mb-8 grid gap-4 sm:grid-cols-2">
        <StatCard label="Assignment average" value={assignAvg != null ? `${assignAvg}%` : "—"} />
      </div>

      {/* Assignment marks */}
      <section>
        <h2 className="mb-3 font-semibold text-lg">Assignments</h2>
        {!submissions || submissions.length === 0 ? (
          <EmptyState title="No assignments submitted yet" body="Submit an assignment to see your marks here." />
        ) : (
          <ul className="space-y-3">
            {submissions.map((s) => {
              const asgn = Array.isArray(s.assignment) ? s.assignment[0] : s.assignment;
              const lesson = getLesson(asgn as { lesson?: unknown } | null);
              const course = getCourse(lesson);
              return (
                <li key={s.id} className="rounded-2xl border border-line bg-surface px-5 py-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-muted">{course?.title ?? "Course"}</p>
                      <p className="font-medium text-sm">{lesson?.title ?? "Assignment"}</p>
                      <p className="text-xs text-muted">{new Date(s.submitted_at).toLocaleDateString()}</p>
                    </div>
                    <div className="text-right shrink-0">
                      {s.marks != null ? (
                        <p className="font-semibold text-brand-strong">
                          {s.marks}/{asgn?.max_marks ?? "?"} marks
                        </p>
                      ) : (
                        <p className="text-xs text-muted">Awaiting grade</p>
                      )}
                    </div>
                  </div>
                  {s.feedback && (
                    <p className="mt-2 text-sm text-muted">{s.feedback}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
