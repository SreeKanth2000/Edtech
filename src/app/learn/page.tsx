import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, StatCard } from "@/components/app-shell";
import { ButtonLink } from "@/components/ui";
import { ProfileNudge } from "@/components/profile-nudge";
import { requireRole } from "@/lib/auth";
import { getMyDetails } from "@/lib/profile-details";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

type EnrolledCourse = { id: string; slug: string; title: string; subject: string; class_level: number };

export default async function StudentDashboard() {
  const user = await requireRole("student");
  const supabase = await createClient();

  const [{ data: enrolments }, { count: completedCount }, { count: openDoubts }] = await Promise.all([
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
  ]);

  const courses = (enrolments ?? [])
    .map((e) => (Array.isArray(e.course) ? e.course[0] : e.course) as EnrolledCourse | null)
    .filter((c): c is EnrolledCourse => Boolean(c));

  return (
    <>
      <PageHeader title={`Hi, ${user.fullName.split(" ")[0]}`} description="Pick up where you left off." />
      {!(await getMyDetails(user.id, user.fullName, true)).complete && <ProfileNudge href="/learn/profile" />}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Courses" value={courses.length} />
        <StatCard label="Lessons completed" value={completedCount ?? 0} />
        <StatCard label="Open doubts" value={openDoubts ?? 0} />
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
          {courses.map((c) => (
            <li key={c.id}>
              <Link
                href={`/learn/courses/${c.slug}`}
                className="block rounded-2xl border border-line bg-surface p-5 transition hover:border-brand"
              >
                <p className="text-xs font-semibold text-brand">
                  Class {c.class_level} · {c.subject}
                </p>
                <p className="mt-1 font-semibold">{c.title}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
