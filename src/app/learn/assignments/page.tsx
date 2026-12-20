import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Assignments" };

export default async function AssignmentsPage() {
  const user = await requireRole("student");
  const supabase = await createClient();

  // Enrolled course ids
  const { data: enrolments } = await supabase
    .from("enrolments")
    .select("course_id")
    .eq("student_id", user.id);
  const courseIds = (enrolments ?? []).map((e) => e.course_id as string);

  if (courseIds.length === 0) {
    return (
      <>
        <PageHeader title="Assignments" description="Your upcoming and past assignment submissions." />
        <EmptyState title="No assignments yet" body="Assignments appear here when you're enrolled in a course." />
      </>
    );
  }

  // Lessons in enrolled courses
  const { data: lessonRows } = await supabase
    .from("lessons")
    .select("id, title, course_id, courses(slug, title)")
    .in("course_id", courseIds)
    .eq("kind", "assignment");
  const lessonIds = (lessonRows ?? []).map((l) => l.id as string);

  if (lessonIds.length === 0) {
    return (
      <>
        <PageHeader title="Assignments" description="Your upcoming and past assignment submissions." />
        <EmptyState title="No assignments yet" body="Assignments appear here when your teacher adds them." />
      </>
    );
  }

  const { data: assignments } = await supabase
    .from("assignments")
    .select("id, instructions, max_marks, due_at, lesson_id")
    .in("lesson_id", lessonIds)
    .order("due_at", { ascending: true, nullsFirst: false });

  const { data: submissions } = await supabase
    .from("submissions")
    .select("assignment_id, marks, feedback, submitted_at")
    .eq("student_id", user.id);
  const subMap = new Map((submissions ?? []).map((s) => [s.assignment_id as string, s]));

  const lessonMap = new Map((lessonRows ?? []).map((l) => [l.id as string, l]));

  return (
    <>
      <PageHeader title="Assignments" description="Your upcoming and past assignment submissions." />
      {!assignments || assignments.length === 0 ? (
        <EmptyState title="No assignments yet" body="Assignments appear here when your teacher adds them to a lesson." />
      ) : (
        <ul className="space-y-4">
          {assignments.map((a) => {
            const lesson = lessonMap.get(a.lesson_id);
            const course = lesson
              ? (Array.isArray((lesson as { courses: unknown }).courses)
                  ? ((lesson as { courses: unknown[] }).courses[0] as { slug: string; title: string })
                  : (lesson as unknown as { courses: { slug: string; title: string } | null }).courses)
              : null;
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
                        Submitted{sub.marks != null ? ` · ${sub.marks}/${a.max_marks}` : ""}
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
