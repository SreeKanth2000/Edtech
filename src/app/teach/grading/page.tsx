import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { GradeForm } from "./grade-form";

export const metadata: Metadata = { title: "Grading queue" };

export default async function GradingQueue() {
  const user = await requireRole("teacher");
  const supabase = await createClient();

  // Ungraded submissions for this teacher's courses
  const { data: submissions } = await supabase
    .from("submissions")
    .select(`
      id, file_path, submitted_at, marks, feedback,
      student:students(profile:profiles(full_name)),
      assignment:assignments(
        id, instructions, max_marks,
        lesson:lessons(title, course_id, courses(title))
      )
    `)
    .is("graded_at", null)
    .order("submitted_at");

  // Filter to this teacher's courses
  const { data: teacherCourses } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id);
  const myCourseIds = new Set((teacherCourses ?? []).map((r) => r.course_id as string));

  const mine = (submissions ?? []).filter((s) => {
    const asgn = Array.isArray(s.assignment) ? s.assignment[0] : s.assignment;
    const lesson = asgn ? (Array.isArray((asgn as { lesson: unknown }).lesson) ? ((asgn as { lesson: unknown[] }).lesson[0] as { course_id: string }) : (asgn as unknown as { lesson: { course_id: string } | null }).lesson) : null;
    return lesson && myCourseIds.has(lesson.course_id);
  });

  return (
    <>
      <PageHeader title="Grading queue" description={`${mine.length} ungraded submission${mine.length === 1 ? "" : "s"}`} />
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
                    <p className="text-xs text-muted">Submitted {new Date(s.submitted_at).toLocaleDateString()}</p>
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
  );
}
