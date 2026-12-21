import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { mobileForInput, SYLLABUSES } from "@/lib/profile-fields";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, t } from "@/db";
import { teacherCourses as listTeacherCourses } from "@/lib/data/courses";

export const metadata: Metadata = { title: "Students" };

export default async function StudentsPage() {
  const user = await requireRole("teacher");
  const db = getDb();

  // Students enrolled in this teacher's courses (canViewStudent: only these).
  const teacherCourses = await listTeacherCourses(db, user.id);
  const courseIds = teacherCourses.map((c) => c.id);

  if (courseIds.length === 0) {
    return (
      <>
        <PageHeader title="Students" />
        <EmptyState title="No courses assigned" body="Students will appear here once you have courses." />
      </>
    );
  }

  const enrolments = await db
    .select({ course_id: t.enrolments.courseId, id: t.profiles.id, full_name: t.profiles.fullName, email: t.user.email })
    .from(t.enrolments)
    .innerJoin(t.profiles, eq(t.profiles.id, t.enrolments.studentId))
    .innerJoin(t.user, eq(t.user.id, t.enrolments.studentId))
    .where(inArray(t.enrolments.courseId, courseIds))
    .orderBy(desc(t.enrolments.createdAt));

  // Group by student
  type Details = { mobile: string | null; parent: string | null; about: string };
  const studentMap = new Map<string, { name: string; email: string | null; courses: string[]; details: Details | null }>();
  for (const e of enrolments) {
    const courseTitle = teacherCourses.find((c) => c.id === e.course_id)?.title ?? null;
    if (!studentMap.has(e.id)) {
      // Phone-only accounts have a placeholder email; don't show it.
      studentMap.set(e.id, { name: e.full_name, email: e.email.endsWith("@phone.invalid") ? null : e.email, courses: [], details: null });
    }
    if (courseTitle) studentMap.get(e.id)!.courses.push(courseTitle);
  }

  // Personal details, for exactly these students (all enrolled in this teacher's courses).
  const detailRows = studentMap.size
    ? await db
        .select({
          profile_id: t.profileDetails.profileId,
          mobile: t.profileDetails.mobile,
          parent_mobile: t.profileDetails.parentMobile,
          school_name: t.profileDetails.schoolName,
          grade: t.profileDetails.grade,
          syllabus: t.profileDetails.syllabus,
          city: t.profileDetails.city,
        })
        .from(t.profileDetails)
        .where(inArray(t.profileDetails.profileId, [...studentMap.keys()]))
    : [];
  const phone = (e164: string | null) => (e164 ? `+91 ${mobileForInput(e164)}` : null);
  for (const d of detailRows) {
    const s = studentMap.get(d.profile_id);
    if (!s) continue;
    const syllabus = SYLLABUSES.find((x) => x.value === d.syllabus)?.label;
    s.details = {
      mobile: phone(d.mobile),
      parent: phone(d.parent_mobile),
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
