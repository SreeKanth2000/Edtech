import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { asc, desc, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { RoleSelect } from "../users/role-select";
import { AssignCourseForm, AssignedCourseChip } from "./assign-course-form";

export const metadata: Metadata = { title: "Teachers" };

/** Every registered user with their email; the admin sets each role here. New sign-ups are students. */
export default async function AdminTeachers() {
  const me = await requireRole("admin");
  const db = await getDb();

  const [userRows, courses, assignments] = await Promise.all([
    db
      .select({ id: t.profiles.id, fullName: t.profiles.fullName, role: t.profiles.role, email: t.user.email })
      .from(t.profiles)
      .innerJoin(t.user, eq(t.user.id, t.profiles.id))
      .orderBy(desc(t.profiles.createdAt)),
    db.select({ id: t.courses.id, title: t.courses.title }).from(t.courses).orderBy(asc(t.courses.title)),
    db.select({ teacherId: t.courseTeachers.teacherId, courseId: t.courseTeachers.courseId }).from(t.courseTeachers),
  ]);
  const users = userRows.map((u) => ({ ...u, email: u.email.endsWith("@phone.invalid") ? null : u.email }));

  const assignMap = new Map<string, string[]>();
  for (const a of assignments) {
    if (!assignMap.has(a.teacherId)) assignMap.set(a.teacherId, []);
    assignMap.get(a.teacherId)!.push(a.courseId);
  }

  const count = (role: string) => users.filter((u) => u.role === role).length;

  return (
    <>
      <PageHeader
        title="Teachers"
        description={`${users.length} registered · ${count("teacher")} teachers · ${count("admin")} admins · ${count("student")} students`}
      />

      <div className="rounded-2xl border border-line bg-surface overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-line/30">
            <tr>
              <th className="px-5 py-3 text-left font-semibold">Email</th>
              <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Name</th>
              <th className="px-5 py-3 text-left font-semibold">Role</th>
              <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Courses taught</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((u) => {
              const assigned = assignMap.get(u.id) ?? [];
              const mine = assigned.map((cid) => ({ id: cid, title: courses.find((c) => c.id === cid)?.title ?? "Deleted course" }));
              return (
                <tr key={u.id} className="hover:bg-line/20 align-top">
                  <td className="px-5 py-3 font-medium">{u.email ?? "—"}</td>
                  <td className="px-5 py-3 text-muted hidden sm:table-cell">{u.fullName || "—"}</td>
                  <td className="px-5 py-3">
                    {/* Admins can't demote themselves here, so the panel can't lock its last admin out. */}
                    {u.id === me.id ? (
                      <span className="text-xs font-medium">admin (you)</span>
                    ) : (
                      <RoleSelect userId={u.id} current={u.role} />
                    )}
                  </td>
                  <td className="px-5 py-3 hidden md:table-cell">
                    {u.role === "teacher" ? (
                      <div className="space-y-2">
                        {mine.length > 0 && (
                          <ul className="flex flex-wrap gap-1.5" aria-label="Assigned courses">
                            {mine.map((c) => (
                              <AssignedCourseChip key={c.id} teacherId={u.id} course={c} />
                            ))}
                          </ul>
                        )}
                        <AssignCourseForm teacherId={u.id} courses={courses.filter((c) => !assigned.includes(c.id))} />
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
