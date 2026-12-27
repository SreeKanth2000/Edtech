import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { chaptersWithLessons, courseTeacherNames } from "@/lib/data/courses";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { CourseDetailsForm, CourseStatusButton, type ListingOption } from "./course-forms";
import { getCatalogue } from "@/lib/programmes";
import { AddBatchForm, BatchRow, BatchSelect, EnrolStudentForm } from "./student-forms";
import { courseBatchBase } from "@/lib/data/batches";
import { batchName } from "@/lib/batch-names";
import { lastOutlineImport } from "@/lib/outline/import";
import { OutlinePanel } from "./outline-panel";

export const metadata: Metadata = { title: "Edit course" };

export default async function AdminCourseEdit({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireRole("admin");
  const db = await getDb();

  const course = await db.select().from(t.courses).where(eq(t.courses.id, courseId)).get();
  if (!course) notFound();

  const outlineRun = await lastOutlineImport(db, courseId);
  const [sections, teachers, teacherRows, students, waitingDoubts, batchRows] = await Promise.all([
    chaptersWithLessons(db, courseId),
    courseTeacherNames(db, courseId),
    db
      .select({ id: t.courseTeachers.teacherId, name: t.profiles.fullName })
      .from(t.courseTeachers)
      .innerJoin(t.profiles, eq(t.profiles.id, t.courseTeachers.teacherId))
      .where(eq(t.courseTeachers.courseId, courseId))
      .orderBy(asc(t.profiles.fullName)),
    db
      .select({
        id: t.enrolments.studentId,
        name: t.profiles.fullName,
        email: t.user.email,
        batchId: t.enrolments.batchId,
        teacherId: t.batches.teacherId,
        since: t.enrolments.createdAt,
      })
      .from(t.enrolments)
      .leftJoin(t.batches, eq(t.batches.id, t.enrolments.batchId))
      .innerJoin(t.profiles, eq(t.profiles.id, t.enrolments.studentId))
      .innerJoin(t.user, eq(t.user.id, t.enrolments.studentId))
      .where(eq(t.enrolments.courseId, courseId))
      .orderBy(desc(t.enrolments.createdAt)),
    db
      .select({ studentId: t.doubts.studentId, n: count() })
      .from(t.doubts)
      .where(and(eq(t.doubts.courseId, courseId), eq(t.doubts.status, "open")))
      .groupBy(t.doubts.studentId),
    db
      .select({ id: t.batches.id, name: t.batches.name, number: t.batches.number, teacherId: t.batches.teacherId, students: count(t.enrolments.id) })
      .from(t.batches)
      .leftJoin(t.enrolments, eq(t.enrolments.batchId, t.batches.id))
      .where(eq(t.batches.courseId, courseId))
      .groupBy(t.batches.id, t.batches.name, t.batches.number, t.batches.teacherId)
      .orderBy(asc(t.batches.number)),
  ]);
  const enrolled = students.length;
  // The batch new students join: the latest one taught by a course teacher (as pickBatch).
  const teacherIdSet = new Set(teacherRows.map((x) => x.id));
  const currentBatchId = [...batchRows].reverse().find((b) => b.teacherId && teacherIdSet.has(b.teacherId))?.id ?? null;
  // Every programme · board · subject · level, for linking the course to its public subject page.
  const cat = await getCatalogue();
  const nameOf = <T extends { id: string; name: string }>(list: T[], id: string) => list.find((x) => x.id === id)?.name ?? id;
  const listings: ListingOption[] = cat.offerings.flatMap((o) =>
    o.levels.map((l) => ({
      value: `${o.id}|${l.key}`,
      group: nameOf(cat.programmes, o.programmeId),
      label: [nameOf(cat.subjects, o.subjectId), cat.boards.find((b) => b.id === o.boardId)?.shortName, l.code ?? o.code, o.levels.length > 1 ? l.label : null]
        .filter(Boolean)
        .join(" · "),
    })),
  );
  const courseTeachers = teacherRows.map((r) => ({ id: r.id, name: r.name || "Teacher" }));
  const awaiting = students.filter((s) => !s.teacherId).length;
  const load = new Map<string, number>();
  for (const s of students) if (s.teacherId) load.set(s.teacherId, (load.get(s.teacherId) ?? 0) + 1);
  const batchOptions = batchRows.map((b) => ({ id: b.id, name: b.name }));
  const teacherName = new Map(courseTeachers.map((ct) => [ct.id, ct.name]));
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
            free={isFreeEnrolment()}
            courseId={courseId}
            details={{
              title: course.title,
              summary: course.summary ?? "",
              description: course.description ?? "",
              qualificationId: course.qualificationId ?? "",
              priceRupees: course.pricePaise > 0 ? String(course.pricePaise / 100) : "",
              listing: course.offeringId && course.level ? `${course.offeringId}|${course.level}` : "",
            }}
            listings={listings}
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
                    {i + 1}. {s.title} <span className="text-xs text-muted">· {s.lessons.length} lesson{s.lessons.length === 1 ? "" : "s"}</span>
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

      <section className="mt-6 rounded-2xl border border-line bg-surface p-6 space-y-4">
        <div>
          <h2 className="font-semibold">
            Batches <span className="text-xs font-normal text-muted">· {batchRows.length} batch{batchRows.length === 1 ? "" : "es"}</span>
          </h2>
          <p className="text-sm text-muted">
            Each batch has one teacher, who answers its students&apos; doubts and grades their work. Names come from the course, and new students join the latest batch that has a teacher.
          </p>
        </div>
        {batchRows.length > 0 && (
          <ul className="divide-y divide-line">
            {batchRows.map((b) => (
              <BatchRow key={`${b.id}:${b.name}:${b.teacherId}`} courseId={courseId} batch={b} current={b.id === currentBatchId} teachers={courseTeachers} />
            ))}
          </ul>
        )}
        <div className="max-w-2xl">
          <AddBatchForm courseId={courseId} nextName={batchName(await courseBatchBase(db, courseId), (batchRows.at(-1)?.number ?? 0) + 1)} teachers={courseTeachers} />
        </div>
      </section>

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
                  <th className="py-2 pr-4 font-semibold">Batch</th>
                  <th className="py-2 pr-4 font-semibold">Teacher</th>
                  <th className="py-2 pr-4 font-semibold">Waiting doubts</th>
                  <th className="hidden py-2 font-semibold sm:table-cell">Enrolled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {students.map((st) => (
                  <tr key={st.id} className="align-top transition-colors hover:bg-line/20">
                    <td className="py-3 pr-4">
                      <p className="font-medium">{st.name || "Student"}</p>
                      {!st.email.endsWith("@phone.invalid") && <p className="text-xs text-muted">{st.email}</p>}
                    </td>
                    <td className="py-3 pr-4 min-w-48">
                      <BatchSelect courseId={courseId} studentId={st.id} current={st.batchId} batches={batchOptions} />
                    </td>
                    <td className="py-3 pr-4">
                      {st.teacherId ? teacherName.get(st.teacherId) ?? "Teacher" : <span className="text-xs font-semibold text-danger">Awaiting teacher</span>}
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
      <section className="mt-6 rounded-2xl border border-line bg-surface p-6 space-y-3">
        <h2 className="font-semibold">Chapters and lessons from the textbook</h2>
        <OutlinePanel
          courseId={courseId}
          last={
            outlineRun
              ? `Last filled ${outlineRun.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })} from "${outlineRun.bookTitle}": ${outlineRun.chaptersAdded} chapters and ${outlineRun.lessonsAdded} lessons added.`
              : null
          }
        />
      </section>
    </>
  );
}
