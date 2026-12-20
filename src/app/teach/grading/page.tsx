import type { Metadata } from "next";
import Link from "@/components/app-link";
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

  // Test and quiz attempts whose result isn't published yet, in this teacher's courses only.
  const { data: attempts } = await supabase
    .from("assessment_attempts")
    .select("id, submitted_at, score, max_score, assessment:assessments(id, title, kind, course_id, course:courses(title), batch:batches(name)), student:students(profile:profiles(full_name)), assessment_attempt_files(count), grade:attempt_grades(published_at), review:attempt_ai_reviews(status)")
    .order("submitted_at");
  const one = <T,>(x: T | T[] | null | undefined): T | null => (Array.isArray(x) ? (x[0] ?? null) : (x ?? null));
  type AttemptAssessment = { id: string; title: string; kind: string; course_id: string; course: unknown; batch: unknown };
  const toMark = (attempts ?? []).filter((t) => {
    const a = one(t.assessment as AttemptAssessment | AttemptAssessment[] | null);
    const grade = one(t.grade as { published_at: string | null } | { published_at: string | null }[] | null);
    return a && myCourseIds.has(a.course_id) && !grade?.published_at;
  });

  const mine = (submissions ?? []).filter((s) => {
    const asgn = Array.isArray(s.assignment) ? s.assignment[0] : s.assignment;
    const lesson = asgn ? (Array.isArray((asgn as { lesson: unknown }).lesson) ? ((asgn as { lesson: unknown[] }).lesson[0] as { course_id: string }) : (asgn as unknown as { lesson: { course_id: string } | null }).lesson) : null;
    return lesson && myCourseIds.has(lesson.course_id);
  });

  return (
    <>
      <PageHeader
        title="Grading queue"
        description={`${toMark.length} test${toMark.length === 1 ? "" : "s"} to mark · ${mine.length} ungraded assignment${mine.length === 1 ? "" : "s"}`}
      />

      <h2 className="mb-3 font-semibold">Tests and quizzes to mark</h2>
      {toMark.length === 0 ? (
        <p className="mb-10 text-sm text-muted">No tests waiting to be marked or published.</p>
      ) : (
        <ul className="mb-10 divide-y divide-line rounded-2xl border border-line bg-surface">
          {toMark.map((t) => {
            const a = one(t.assessment as AttemptAssessment | AttemptAssessment[] | null)!;
            const course = one(a.course as { title: string } | { title: string }[] | null);
            const batch = one(a.batch as { name: string } | { name: string }[] | null);
            const student = one(t.student as { profile: unknown } | { profile: unknown }[] | null);
            const profile = one(student?.profile as { full_name: string } | { full_name: string }[] | null);
            const pages = one(t.assessment_attempt_files as { count: number }[] | null)?.count ?? 0;
            const grade = one(t.grade as { published_at: string | null } | { published_at: string | null }[] | null);
            const review = one(t.review as { status: string } | { status: string }[] | null);
            const state = grade
              ? "Marked · publish →"
              : review?.status === "done"
                ? "AI reviewed · mark →"
                : review?.status === "running" || review?.status === "pending"
                  ? "AI reviewing… →"
                  : "Mark →";
            return (
              <li key={t.id}>
                <Link
                  href={`/teach/courses/${a.course_id}/assessments/${a.id}/attempts/${t.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-line/30"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{profile?.full_name || "Student"}</p>
                    <p className="text-xs text-muted">
                      {course?.title ?? "Course"} › {a.title} · {batch?.name ?? "All students"} · submitted{" "}
                      {new Date(t.submitted_at).toLocaleDateString()}
                      {pages > 0 ? ` · ${pages} handwritten page${pages === 1 ? "" : "s"}` : ""}
                    </p>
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
