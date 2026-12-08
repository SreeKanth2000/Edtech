import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { mobileForInput, SYLLABUSES } from "@/lib/profile-fields";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Students" };

export default async function StudentsPage() {
  const user = await requireRole("teacher");
  const supabase = await createClient();

  // Students enrolled in this teacher's courses
  const { data: teacherCourses } = await supabase
    .from("course_teachers")
    .select("course_id, courses(id, title)")
    .eq("teacher_id", user.id);

  const courseIds = (teacherCourses ?? []).map((r) => r.course_id as string);

  if (courseIds.length === 0) {
    return (
      <>
        <PageHeader title="Students" />
        <EmptyState title="No courses assigned" body="Students will appear here once you have courses." />
      </>
    );
  }

  const { data: enrolments } = await supabase
    .from("enrolments")
    .select(`
      id, created_at, course_id,
      student:students(profile:profiles(id, full_name))
    `)
    .in("course_id", courseIds)
    .order("created_at", { ascending: false });

  // Group by student
  type Details = { mobile: string | null; parent: string | null; about: string };
  const studentMap = new Map<string, { name: string; email: string | null; courses: string[]; details: Details | null }>();
  for (const e of enrolments ?? []) {
    const student = (Array.isArray(e.student) ? e.student[0] : e.student) as { profile: { id: string; full_name: string }[] | { id: string; full_name: string } | null } | null;
    const profile = student?.profile ? (Array.isArray(student.profile) ? student.profile[0] : student.profile) : null;
    if (!profile) continue;
    const course = (teacherCourses ?? []).find((c) => c.course_id === e.course_id);
    const courseTitle = course ? (Array.isArray((course as { courses: unknown }).courses) ? ((course as { courses: { title: string }[] }).courses[0]?.title) : ((course as unknown as { courses: { title: string } | null }).courses?.title)) : null;
    if (!studentMap.has(profile.id)) {
      studentMap.set(profile.id, { name: profile.full_name, email: null, courses: [], details: null });
    }
    if (courseTitle) studentMap.get(profile.id)!.courses.push(courseTitle);
  }

  const { data: emailRows } = await supabase.rpc("user_emails", { ids: [...studentMap.keys()] });
  for (const r of (emailRows as { id: string; email: string }[] | null) ?? []) {
    const s = studentMap.get(r.id);
    if (s) s.email = r.email;
  }
  // Personal details: RLS (can_view_student) returns them only for students
  // enrolled in this teacher's courses.
  const { data: detailRows } = await supabase
    .from("profile_details")
    .select("profile_id, mobile, parent_mobile, school_name, grade, syllabus, city")
    .in("profile_id", [...studentMap.keys()]);
  const phone = (e164: string | null) => (e164 ? `+91 ${mobileForInput(e164)}` : null);
  for (const d of detailRows ?? []) {
    const s = studentMap.get(d.profile_id as string);
    if (!s) continue;
    const syllabus = SYLLABUSES.find((x) => x.value === d.syllabus)?.label;
    s.details = {
      mobile: phone(d.mobile as string | null),
      parent: phone(d.parent_mobile as string | null),
      about: [d.school_name, d.grade, syllabus, d.city].filter(Boolean).join(" · "),
    };
  }
  const students = [...studentMap.values()];

  return (
    <>
      <PageHeader
        title="Students"
        description={`${students.length} student${students.length === 1 ? "" : "s"} across your courses. Contact details are private: only their teachers and the academy see them.`}
      />
      {students.length === 0 ? (
        <EmptyState title="No students enrolled yet" body="Students appear here when they enrol in your courses." />
      ) : (
        <div className="rounded-2xl border border-line bg-surface overflow-hidden">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-line/30">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Name</th>
                <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Email</th>
                <th className="px-5 py-3 text-left font-semibold hidden lg:table-cell">Mobile</th>
                <th className="px-5 py-3 text-left font-semibold hidden lg:table-cell">Parent mobile</th>
                <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Courses</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {students.map((s, i) => (
                <tr key={i} className="hover:bg-line/20">
                  <td className="px-5 py-3">
                    <p className="font-medium">{s.name}</p>
                    {s.details?.about && <p className="text-xs text-muted">{s.details.about}</p>}
                  </td>
                  <td className="px-5 py-3 text-muted hidden sm:table-cell">{s.email ?? "—"}</td>
                  <td className="px-5 py-3 text-muted hidden lg:table-cell whitespace-nowrap">{s.details?.mobile ?? "—"}</td>
                  <td className="px-5 py-3 text-muted hidden lg:table-cell whitespace-nowrap">{s.details?.parent ?? "—"}</td>
                  <td className="px-5 py-3 text-muted hidden md:table-cell">{s.courses.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
