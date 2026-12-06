import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AssignCourseForm } from "./assign-course-form";
import { PromoteForm } from "./promote-form";

export const metadata: Metadata = { title: "Teachers" };

export default async function AdminTeachers() {
  await requireRole("admin");
  const supabase = await createClient();

  const [{ data: teachers }, { data: courses }, { data: assignments }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("role", "teacher").order("full_name"),
    supabase.from("courses").select("id, title").order("title"),
    supabase.from("course_teachers").select("teacher_id, course_id"),
  ]);

  const { data: emailRows } = await supabase.rpc("user_emails", { ids: (teachers ?? []).map((t) => t.id) });
  const emails = new Map((emailRows as { id: string; email: string }[] | null ?? []).map((r) => [r.id, r.email]));

  const assignMap = new Map<string, string[]>();
  for (const a of assignments ?? []) {
    if (!assignMap.has(a.teacher_id)) assignMap.set(a.teacher_id, []);
    assignMap.get(a.teacher_id)!.push(a.course_id);
  }

  return (
    <>
      <PageHeader title="Teachers" description={`${teachers?.length ?? 0} teacher${teachers?.length === 1 ? "" : "s"}`} />

      <section className="mb-8 space-y-4">
        {(teachers ?? []).map((t) => {
          const assigned = assignMap.get(t.id) ?? [];
          const assignedTitles = assigned.map((cid) => courses?.find((c) => c.id === cid)?.title ?? cid);
          return (
            <div key={t.id} className="rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap justify-between gap-3">
                <div>
                  <p className="font-semibold">{t.full_name ?? "—"}</p>
                  <p className="text-xs text-muted">{emails.get(t.id) ?? "—"}</p>
                  {assignedTitles.length > 0 && (
                    <p className="mt-1 text-xs text-muted">Courses: {assignedTitles.join(", ")}</p>
                  )}
                </div>
                <AssignCourseForm
                  teacherId={t.id}
                  courses={(courses ?? []).filter((c) => !assigned.includes(c.id))}
                />
              </div>
            </div>
          );
        })}
      </section>

      <div className="rounded-2xl border border-dashed border-line p-6">
        <h2 className="mb-3 font-semibold text-sm">Promote a user to teacher</h2>
        <PromoteForm />
      </div>
    </>
  );
}
