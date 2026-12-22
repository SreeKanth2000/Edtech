import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui";
import { CourseUploadForm } from "@/components/resources/upload-form";
import { ResourceSearch } from "@/components/resources/resource-search";
import { ResourceTable } from "@/components/resources/resource-table";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { courseLevels, listCourseResources, shareableBatches } from "@/lib/data/course-resources";
import { canManageCourseResources } from "@/lib/permissions";
import { isR2Configured } from "@/lib/r2";
import { getCatalogue } from "@/lib/programmes";
import { tagOptions } from "@/lib/resources/tag-options";

export const metadata: Metadata = { title: "Resources" };

export default async function CourseResources({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ courseId }, { q }] = await Promise.all([params, searchParams]);
  const user = await requireRole("teacher");
  const db = getDb();
  if (!(await canManageCourseResources(db, { id: user.id, role: user.role }, courseId))) notFound();
  const viewer = { id: user.id, role: user.role };
  const [course, chapters, rows, levels, batches, catalogue] = await Promise.all([
    db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    db.select({ id: t.chapters.id, title: t.chapters.title }).from(t.chapters).where(eq(t.chapters.courseId, courseId)).orderBy(asc(t.chapters.position)),
    listCourseResources(db, courseId, viewer),
    courseLevels(db, courseId),
    shareableBatches(db, courseId, viewer),
    getCatalogue(),
  ]);
  const tags = tagOptions(catalogue);
  if (!course) notFound();
  const ready = rows.filter((r) => r.status === "ready").length;
  const library = rows.filter((r) => r.scope === "library");
  const mine = rows.filter((r) => r.scope !== "library");
  const batchesByCourse = { [courseId]: batches };

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}`} className="hover:text-ink">← {course.title}</Link>
      </nav>
      <PageHeader
        title="Resources"
        description="The course library and your own files. The AI assistant answers only from these, and you can share any of them with your batches."
      />
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">Search</h2>
        {rows.length > 0 && (
          <p className="text-sm text-muted">
            {ready} of {rows.length} ready for the assistant ·{" "}
            <Link href={`/teach/courses/${courseId}`} className="font-semibold text-brand-strong hover:underline">
              Back to the course to Ask or generate →
            </Link>
          </p>
        )}
      </div>
      {ready > 0 && (
        <div className="mb-8">
          <ResourceSearch courseId={courseId} initialQuery={q?.slice(0, 200)} />
        </div>
      )}

      <section className="mb-10">
        <div className="mb-3">
          <h2 className="font-display text-xl font-semibold">Library</h2>
          <p className="text-sm text-muted">Books the admin added for this course or tagged with its subject. You have them because you teach it.</p>
        </div>
        {library.length ? (
          <ResourceTable rows={library} batchesByCourse={batchesByCourse} tags={tags} shareCourseId={courseId} />
        ) : (
          <EmptyState title="The library is empty" body="Files the admin adds for this course appear here." />
        )}
      </section>

      <section id="mine" className="scroll-mt-24">
        <div className="mb-3">
          <h2 className="font-display text-xl font-semibold">My resources</h2>
          <p className="text-sm text-muted">Only you and admins see these, and only your AI assistant uses them.</p>
        </div>
        <Card className="mb-4">
          <CourseUploadForm courseId={courseId} chapters={chapters} levels={levels} storageReady={isR2Configured()} />
        </Card>
        {mine.length ? (
          <ResourceTable rows={mine} batchesByCourse={batchesByCourse} tags={tags} shareCourseId={courseId} />
        ) : (
          <EmptyState title="Nothing uploaded yet" body="Upload your notes, worksheets or past slides. Once a file is read, your AI assistant can use it." />
        )}
      </section>
    </>
  );
}
