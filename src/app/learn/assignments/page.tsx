import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, t } from "@/db";

export const metadata: Metadata = { title: "Assignments" };

export default async function AssignmentsPage() {
  const user = await requireRole("student");
  const db = getDb();

  // Enrolled course ids
  const enrolments = await db.select({ course_id: t.enrolments.courseId }).from(t.enrolments).where(eq(t.enrolments.studentId, user.id));
  const courseIds = enrolments.map((e) => e.course_id);

  if (courseIds.length === 0) {
    return (
      <>
        <PageHeader title="Assignments" description="Your upcoming and past assignment submissions." />
        <EmptyState title="No assignments yet" body="Assignments appear here when you're enrolled in a course." />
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
        <PageHeader title="Assignments" description="Your upcoming and past assignment submissions." />
        <EmptyState title="No assignments yet" body="Assignments appear here when your teacher adds them." />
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
      <PageHeader title="Assignments" description="Your upcoming and past assignment submissions." />
      {!assignments || assignments.length === 0 ? (
        <EmptyState title="No assignments yet" body="Assignments appear here when your teacher adds them to a lesson." />
      ) : (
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
      )}
    </>
  );
}
