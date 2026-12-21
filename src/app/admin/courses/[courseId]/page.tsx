import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { count, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { chaptersWithLessons, courseTeacherNames } from "@/lib/data/courses";
import { CourseDetailsForm, CourseStatusButton } from "./course-forms";

export const metadata: Metadata = { title: "Edit course" };

export default async function AdminCourseEdit({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  await requireRole("admin");
  const db = await getDb();

  const course = await db.select().from(t.courses).where(eq(t.courses.id, courseId)).get();
  if (!course) notFound();

  const [sections, teachers, [{ enrolled }]] = await Promise.all([
    chaptersWithLessons(db, courseId),
    courseTeacherNames(db, courseId),
    db.select({ enrolled: count() }).from(t.enrolments).where(eq(t.enrolments.courseId, courseId)),
  ]);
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
              <p className="text-sm">{teachers.join(", ")}</p>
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
    </>
  );
}
