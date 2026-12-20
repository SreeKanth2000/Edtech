import type { Metadata } from "next";
import Link from "@/components/app-link";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My courses" };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-line text-muted",
  review: "bg-amber-100 text-amber-700",
  published: "bg-brand/10 text-brand-strong",
  archived: "bg-line text-muted",
};

export default async function TeacherCourses() {
  const user = await requireRole("teacher");
  const supabase = await createClient();

  const { data: rows } = await supabase
    .from("course_teachers")
    .select("course:courses(id, title, status, qualification_id, subject, description)")
    .eq("teacher_id", user.id);

  const courses = (rows ?? []).map((r) => (Array.isArray(r.course) ? r.course[0] : r.course) as {
    id: string; title: string; status: string; qualification_id: string | null; subject: string; description: string | null;
  } | null).filter(Boolean);

  return (
    <>
      <PageHeader title="My courses" description="Courses assigned to you." />
      {courses.length === 0 ? (
        <EmptyState
          title="No courses assigned"
          body="An admin will assign courses to you. They'll appear here, ready to build."
        />
      ) : (
        <ul className="space-y-3">
          {courses.map((c) => (
            <li key={c!.id}>
              <Link
                href={`/teach/courses/${c!.id}`}
                className="lift flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface px-5 py-4 transition-colors hover:border-brand-strong/40"
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate">{c!.title}</p>
                  <p className="text-sm text-muted">{c!.qualification_id ?? c!.subject}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[c!.status] ?? ""}`}>
                  {c!.status}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
