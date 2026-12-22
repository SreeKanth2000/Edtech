import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { chaptersWithLessons, courseTeacherNames } from "@/lib/data/courses";
import { CourseDetailsForm, CourseStatusButton } from "./course-forms";
import { EnrolStudentForm, TeacherSelect } from "./student-forms";

export const metadata: Metadata = { title: "Edit course" };

export default async function AdminCourseEdit({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireRole("admin");
  const db = await getDb();

  const course = await db.select().from(t.courses).where(eq(t.courses.id, courseId)).get();
  if (!course) notFound();

  const [sections, teachers, teacherRows, students, waitingDoubts] = await Promise.all([
    chaptersWithLessons(db, courseId),
    courseTeacherNames(db, courseId),
    db
      .select({ id: t.courseTeachers.teacherId, name: t.profiles.fullName })
      .from(t.courseTeachers)
      .innerJoin(t.profiles, eq(t.profiles.id, t.courseTeachers.teacherId))
      .where(eq(t.courseTeachers.courseId, courseId))
      .orderBy(asc(t.profiles.fullName)),
    db
      .select({ id: t.enrolments.studentId, name: t.profiles.fullName, email: t.user.email, teacherId: t.enrolments.teacherId, since: t.enrolments.createdAt })
      .from(t.enrolments)
      .innerJoin(t.profiles, eq(t.profiles.id, t.enrolments.studentId))
      .innerJoin(t.user, eq(t.user.id, t.enrolments.studentId))
      .where(eq(t.enrolments.courseId, courseId))
      .orderBy(desc(t.enrolments.createdAt)),
    db
      .select({ studentId: t.doubts.studentId, n: count() })
      .from(t.doubts)
      .where(and(eq(t.doubts.courseId, courseId), eq(t.doubts.status, "open")))
      .groupBy(t.doubts.studentId),
  ]);
  const enrolled = students.length;
  const courseTeachers = teacherRows.map((r) => ({ id: r.id, name: r.name || "Teacher" }));
  const awaiting = students.filter((s) => !s.teacherId).length;
  const load = new Map<string, number>();
  for (const s of students) if (s.teacherId) load.set(s.teacherId, (load.get(s.teacherId) ?? 0) + 1);
  const lessonCount = sections.reduce((n, s) => n + s.lessons.length, 0);
  const published = course.status === "published";

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/admin/courses" className="hover:text-ink">← All courses</Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={course.title}
          description={`${published ? "Published: students can see it" : `${course.status === "draft" ? "Draft" : course.status}: students can't see it yet`} · ${enrolled} enrolled`}
        />
        <CourseStatusButton courseId={courseId} status={course.status} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="mb-4 font-semibold">Course details</h2>
          <CourseDetailsForm
            courseId={courseId}
            details={{
              title: course.title,
              summary: course.summary ?? "",
              description: course.description ?? "",
              qualificationId: course.qualificationId ?? "",
              priceRupees: course.pricePaise > 0 ? String(course.pricePaise / 100) : "",
            }}
          />
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-6 space-y-2">
            <h2 className="font-semibold">Teachers</h2>
            {teachers.length > 0 ? (
              <ul className="space-y-1 text-sm">
                {courseTeachers.map((ct) => (
                  <li key={ct.id} className="flex justify-between gap-2">
                    <span>{ct.name}</span>
                    <span className="text-xs text-muted">{load.get(ct.id) ?? 0} students</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No teacher assigned yet.</p>
            )}
            <Link href="/admin/teachers" className="text-sm font-semibold text-brand-strong hover:underline">
              Assign teachers →
            </Link>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 space-y-3">
            <h2 className="font-semibold">
              Content <span className="text-xs font-normal text-muted">· {sections.length} sections · {lessonCount} lessons</span>
            </h2>
            {sections.length === 0 ? (
              <p className="text-sm text-muted">No sections yet. The course&apos;s teachers add sections and lessons from their Course builder.</p>
            ) : (
              <ol className="space-y-1 text-sm">
                {sections.map((s, i) => (
                  <li key={s.id}>
                    {i + 1}. {s.title} <span className="text-xs text-muted">({s.lessons.length})</span>
                  </li>
                ))}
              </ol>
            )}
            {published && (
              <Link href={`/learn/explore/${course.slug}`} className="block text-sm text-muted">
                Students see it at /learn/explore/{course.slug}
              </Link>
            )}
          </div>
        </aside>
      </div>

      <section className="mt-6 rounded-2xl border border-line bg-surface p-6 space-y-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">
            Students <span className="text-xs font-normal text-muted">· {enrolled} enrolled</span>
          </h2>
          {awaiting > 0 && (
            <p className="rounded-full bg-danger/10 px-3 py-1 text-xs font-semibold text-danger">
              {awaiting} awaiting a teacher{teachers.length === 0 ? ": assign one to this course" : ""}
            </p>
          )}
        </div>
        <div className="max-w-xl">
          <EnrolStudentForm courseId={courseId} />
        </div>
        {students.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-line text-left text-xs text-muted">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Student</th>
                  <th className="py-2 pr-4 font-semibold">Teacher</th>
                  <th className="py-2 pr-4 font-semibold">Waiting doubts</th>
                  <th className="hidden py-2 font-semibold sm:table-cell">Enrolled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {students.map((st) => (
                  <tr key={st.id} className="align-top">
                    <td className="py-3 pr-4">
                      <p className="font-medium">{st.name || "Student"}</p>
                      {!st.email.endsWith("@phone.invalid") && <p className="text-xs text-muted">{st.email}</p>}
                    </td>
                    <td className="py-3 pr-4 min-w-48">
                      <TeacherSelect courseId={courseId} studentId={st.id} current={st.teacherId} teachers={courseTeachers} />
                    </td>
                    <td className="py-3 pr-4">{waitingDoubts.find((w) => w.studentId === st.id)?.n ?? 0}</td>
                    <td className="hidden py-3 text-muted sm:table-cell">
                      {st.since.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
