import { ViewTransition } from "react";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { ButtonLink } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My courses" };

type Course = {
  id: string;
  slug: string;
  title: string;
  subject: string;
  qualification_id: string | null;
  enrolment_id: string;
};

export default async function MyCourses() {
  const user = await requireRole("student");
  const supabase = await createClient();

  const { data: rows } = await supabase
    .from("enrolments")
    .select("id, course:courses(id, slug, title, subject, qualification_id)")
    .eq("student_id", user.id)
    .order("created_at", { ascending: false });

  const courses: Course[] = (rows ?? []).map((r) => {
    const c = Array.isArray(r.course) ? r.course[0] : r.course;
    return { ...c, enrolment_id: r.id } as Course;
  });

  return (
    <>
      <PageHeader title="My courses" description="All the courses you're enrolled in." />
      {courses.length === 0 ? (
        <EmptyState
          title="No courses yet"
          body="Browse Economics, Business and Accounting courses for IGCSE, O Level, AS & A Level, IB Diploma and AP."
          action={<ButtonLink href="/courses">Browse courses</ButtonLink>}
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <li key={c.id}>
              <Link
                href={`/learn/courses/${c.slug}`}
                className="block lift rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-strong/40"
              >
                <p className="text-xs font-semibold text-brand-strong uppercase tracking-wide">
                  {c.qualification_id ?? c.subject}
                </p>
                <ViewTransition name={`course-${c.slug}`} share="morph" default="none">
                  <p className="mt-1 w-fit font-semibold">{c.title}</p>
                </ViewTransition>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
