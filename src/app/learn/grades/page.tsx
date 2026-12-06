import type { Metadata } from "next";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Grades" };

export default async function GradesPage() {
  const user = await requireRole("student");
  const supabase = await createClient();

  const [{ data: attempts }, { data: submissions }] = await Promise.all([
    supabase
      .from("quiz_attempts")
      .select("id, score, max_score, submitted_at, quiz:quizzes(lesson:lessons(title, courses(slug, title)))")
      .eq("student_id", user.id)
      .order("submitted_at", { ascending: false }),
    supabase
      .from("submissions")
      .select("id, marks, feedback, submitted_at, assignment:assignments(max_marks, lesson:lessons(title, courses(slug, title)))")
      .eq("student_id", user.id)
      .order("submitted_at", { ascending: false }),
  ]);

  const quizAvg =
    attempts && attempts.length > 0
      ? Math.round(
          (attempts.reduce((s, a) => s + (a.max_score > 0 ? (a.score / a.max_score) * 100 : 0), 0) /
            attempts.length)
        )
      : null;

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
      <PageHeader title="Grades" description="Your quiz scores and assignment marks." />

      <div className="mb-8 grid gap-4 sm:grid-cols-2">
        <StatCard label="Quiz average" value={quizAvg != null ? `${quizAvg}%` : "—"} />
        <StatCard label="Assignment average" value={assignAvg != null ? `${assignAvg}%` : "—"} />
      </div>

      {/* Quiz attempts */}
      <section className="mb-8">
        <h2 className="mb-3 font-semibold text-lg">Quiz attempts</h2>
        {!attempts || attempts.length === 0 ? (
          <EmptyState title="No quiz attempts yet" body="Complete a quiz lesson to see your score here." />
        ) : (
          <ul className="space-y-3">
            {attempts.map((a) => {
              const quiz = Array.isArray(a.quiz) ? a.quiz[0] : a.quiz;
              const lesson = getLesson(quiz as { lesson?: unknown } | null);
              const course = getCourse(lesson);
              const pct = a.max_score > 0 ? Math.round((a.score / a.max_score) * 100) : 0;
              return (
                <li key={a.id} className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface px-5 py-4">
                  <div>
                    <p className="text-xs text-muted">{course?.title ?? "Course"}</p>
                    <p className="font-medium text-sm">{lesson?.title ?? "Quiz"}</p>
                    <p className="text-xs text-muted">{new Date(a.submitted_at).toLocaleDateString()}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`font-semibold text-lg ${pct >= 60 ? "text-brand-strong" : "text-amber-600"}`}>
                      {pct}%
                    </p>
                    <p className="text-xs text-muted">{a.score}/{a.max_score} marks</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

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
