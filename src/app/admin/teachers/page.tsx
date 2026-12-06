import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RoleSelect } from "../users/role-select";
import { AssignCourseForm } from "./assign-course-form";

export const metadata: Metadata = { title: "Teachers" };

/** Every registered user with their email; the admin sets each role here. New sign-ups are students. */
export default async function AdminTeachers() {
  const me = await requireRole("admin");
  const supabase = await createClient();

  const [{ data: users }, { data: courses }, { data: assignments }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, role, created_at").order("created_at", { ascending: false }),
    supabase.from("courses").select("id, title").order("title"),
    supabase.from("course_teachers").select("teacher_id, course_id"),
  ]);

  const { data: emailRows } = await supabase.rpc("user_emails", { ids: (users ?? []).map((u) => u.id) });
  const emails = new Map(((emailRows as { id: string; email: string }[] | null) ?? []).map((r) => [r.id, r.email]));

  const assignMap = new Map<string, string[]>();
  for (const a of assignments ?? []) {
    if (!assignMap.has(a.teacher_id)) assignMap.set(a.teacher_id, []);
    assignMap.get(a.teacher_id)!.push(a.course_id);
  }

  const count = (role: string) => (users ?? []).filter((u) => u.role === role).length;

  return (
    <>
      <PageHeader
        title="Teachers"
        description={`${users?.length ?? 0} registered · ${count("teacher")} teachers · ${count("admin")} admins · ${count("student")} students`}
      />

      <div className="rounded-2xl border border-line bg-surface overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-line/30">
            <tr>
              <th className="px-5 py-3 text-left font-semibold">Email</th>
              <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Name</th>
              <th className="px-5 py-3 text-left font-semibold">Role</th>
              <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Courses</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {(users ?? []).map((u) => {
              const assigned = assignMap.get(u.id) ?? [];
              const titles = assigned.map((cid) => courses?.find((c) => c.id === cid)?.title ?? cid);
              return (
                <tr key={u.id} className="hover:bg-line/20 align-top">
                  <td className="px-5 py-3 font-medium">{emails.get(u.id) ?? "—"}</td>
                  <td className="px-5 py-3 text-muted hidden sm:table-cell">{u.full_name || "—"}</td>
                  <td className="px-5 py-3">
                    {/* Admins can't demote themselves here, so the panel can't lock its last admin out. */}
                    {u.id === me.id ? (
                      <span className="text-xs font-medium">admin (you)</span>
                    ) : (
                      <RoleSelect userId={u.id} current={u.role as string} />
                    )}
                  </td>
                  <td className="px-5 py-3 hidden md:table-cell">
                    {u.role === "teacher" ? (
                      <div className="space-y-2">
                        {titles.length > 0 && <p className="text-xs text-muted">{titles.join(", ")}</p>}
                        <AssignCourseForm teacherId={u.id} courses={(courses ?? []).filter((c) => !assigned.includes(c.id))} />
                      </div>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
