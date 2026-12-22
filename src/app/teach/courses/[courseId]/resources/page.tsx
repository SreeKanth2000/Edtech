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
import { listCourseResources } from "@/lib/data/course-resources";
import { canManageCourseResources } from "@/lib/permissions";
import { isR2Configured } from "@/lib/r2";

export const metadata: Metadata = { title: "Resources" };

export default async function CourseResources({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await requireRole("teacher");
  const db = getDb();
  if (!(await canManageCourseResources(db, { id: user.id, role: user.role }, courseId))) notFound();
  const [course, chapters, rows] = await Promise.all([
    db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    db.select({ id: t.chapters.id, title: t.chapters.title }).from(t.chapters).where(eq(t.chapters.courseId, courseId)).orderBy(asc(t.chapters.position)),
    listCourseResources(db, courseId),
  ]);
  if (!course) notFound();
  const ready = rows.filter((r) => r.status === "ready").length;

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}`} className="hover:text-ink">← {course.title}</Link>
      </nav>
      <PageHeader
        title="Resources"
        description="Textbooks, notes and slides for this course. The AI assistant answers only from what's uploaded here."
      />
      <Card className="mb-8">
        <CourseUploadForm courseId={courseId} chapters={chapters} storageReady={isR2Configured()} />
      </Card>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">Uploaded</h2>
        {rows.length > 0 && (
          <p className="text-sm text-muted">
            {ready} of {rows.length} ready for the assistant ·{" "}
            <Link href={`/teach/courses/${courseId}/assistant`} className="font-semibold text-brand-strong hover:underline">
              Open the AI assistant →
            </Link>
          </p>
        )}
      </div>
      {ready > 0 && (
        <div className="mb-4">
          <ResourceSearch courseId={courseId} />
        </div>
      )}
      {rows.length ? (
        <ResourceTable rows={rows} />
      ) : (
        <EmptyState title="Nothing uploaded yet" body="Upload the textbook, your notes or past slides. Once a file is read, the AI assistant can use it." />
      )}
    </>
  );
}
