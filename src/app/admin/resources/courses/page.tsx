import type { Metadata } from "next";
import Link from "@/components/app-link";
import { asc, eq } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui";
import { CourseUploadForm } from "@/components/resources/upload-form";
import { ResourceSearch } from "@/components/resources/resource-search";
import { ResourceTable } from "@/components/resources/resource-table";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { courseLevels, listCourseResources, shareableBatches } from "@/lib/data/course-resources";
import { isR2Configured } from "@/lib/r2";
import { getCatalogue } from "@/lib/programmes";
import { tagOptions } from "@/lib/resources/tag-options";
import { ResourceFilterBar } from "@/components/resources/filter-bar";

export const metadata: Metadata = { title: "Course resources" };

type Params = { course?: string; subject?: string; programme?: string; level?: string; scope?: string };

export default async function AdminCourseResources({ searchParams }: { searchParams: Promise<Params> }) {
  const { course: courseParam, ...filters } = await searchParams;
  const user = await requireRole("admin");
  const viewer = { id: user.id, role: user.role };
  const db = getDb();
  const courses = await db.select({ id: t.courses.id, title: t.courses.title }).from(t.courses).orderBy(asc(t.courses.title));
  const course = courses.find((c) => c.id === courseParam) ?? null;
  const [rows, chapters, levels, catalogue] = await Promise.all([
    listCourseResources(db, course?.id ?? null, viewer, filters),
    course
      ? db.select({ id: t.chapters.id, title: t.chapters.title }).from(t.chapters).where(eq(t.chapters.courseId, course.id)).orderBy(asc(t.chapters.position))
      : Promise.resolve([]),
    course ? courseLevels(db, course.id) : Promise.resolve([]),
    getCatalogue(),
  ]);
  const tags = tagOptions(catalogue);

  // Batches to share with, for every course on screen.
  const courseIds = course ? [course.id] : [...new Set(rows.map((r) => r.courseId))];
  const batchesByCourse = Object.fromEntries(await Promise.all(courseIds.map(async (id) => [id, await shareableBatches(db, id, viewer)] as const)));

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/admin/resources" className="hover:text-ink">← Resources</Link>
      </nav>
      <PageHeader
        title="Course resources"
        description="Library files reach every teacher of their course and, once tagged with a subject, every course of that subject. Teachers' own files are marked Private."
      />

      <div className="mb-6 flex flex-wrap gap-2">
        <Link
          href="/admin/resources/courses"
          className={`rounded-full px-3 py-1 text-sm font-semibold transition-colors ${!course ? "bg-brand-strong text-brand-ink" : "bg-line/60 text-muted hover:text-ink"}`}
        >
          All courses
        </Link>
        {courses.map((c) => (
          <Link
            key={c.id}
            href={`/admin/resources/courses?course=${c.id}`}
            className={`rounded-full px-3 py-1 text-sm font-semibold transition-colors ${course?.id === c.id ? "bg-brand-strong text-brand-ink" : "bg-line/60 text-muted hover:text-ink"}`}
          >
            {c.title}
          </Link>
        ))}
      </div>

      {course ? (
        <Card className="mb-8">
          <h2 className="mb-4 font-semibold">Upload to {course.title}</h2>
          <CourseUploadForm courseId={course.id} chapters={chapters} levels={levels} storageReady={isR2Configured()} />
        </Card>
      ) : (
        <p className="mb-6 text-sm text-muted">Pick a course to upload to it.</p>
      )}

      {rows.some((r) => r.status === "ready") && (
        <div className="mb-4">
          <ResourceSearch key={course?.id ?? "all"} courseId={course?.id ?? null} showCourse={!course} />
        </div>
      )}
      <ResourceFilterBar options={tags} />
      {rows.length ? (
        <ResourceTable rows={rows} showCourse={!course} showOwner batchesByCourse={batchesByCourse} tags={tags} editTags shareCourseId={course?.id} />
      ) : Object.values(filters).some(Boolean) ? (
        <EmptyState title="Nothing matches these filters" body="Try another subject or level, or clear the filters." />
      ) : (
        <EmptyState title="No course resources yet" body="Teachers upload them from their course page, or pick a course above." />
      )}
    </>
  );
}
