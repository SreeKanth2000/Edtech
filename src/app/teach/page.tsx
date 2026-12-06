import type { Metadata } from "next";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Teacher dashboard" };

type TeacherCourse = { id: string; title: string; status: string; qualification_id: string | null; subject: string };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-line text-muted",
  review: "bg-accent/20 text-ink",
  published: "bg-success/15 text-success",
  archived: "bg-line text-muted",
};

export default async function TeacherDashboard() {
  const user = await requireRole("teacher");
  const supabase = await createClient();

  // RLS limits each query to this teacher's courses.
  const [{ data: rows }, { count: toGrade }, { count: openDoubts }] = await Promise.all([
    supabase
      .from("course_teachers")
      .select("course:courses(id, title, status, qualification_id, subject)")
      .eq("teacher_id", user.id),
    supabase.from("submissions").select("id", { count: "exact", head: true }).is("graded_at", null),
    supabase.from("doubts").select("id", { count: "exact", head: true }).eq("status", "open"),
  ]);

  const courses = (rows ?? [])
    .map((r) => (Array.isArray(r.course) ? r.course[0] : r.course) as TeacherCourse | null)
    .filter((c): c is TeacherCourse => Boolean(c));

  return (
    <>
      <PageHeader title={`Welcome, ${user.fullName.split(" ")[0]}`} description="Your courses and what needs attention." />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="My courses" value={courses.length} />
        <StatCard label="Submissions to grade" value={toGrade ?? 0} />
        <StatCard label="Open doubts" value={openDoubts ?? 0} />
      </div>

      <h2 className="mt-10 mb-4 text-xl font-semibold">My courses</h2>
      {courses.length === 0 ? (
        <EmptyState
          title="No courses assigned yet"
          body="An admin creates each course and assigns it to you. It will appear here, ready to build."
        />
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {courses.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="min-w-0">
                <p className="truncate font-semibold">{c.title}</p>
                <p className="text-sm text-muted">
                  {c.qualification_id ?? c.subject}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[c.status]}`}>
                {c.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
