import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { and, asc, count, eq } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui";
import { CourseUploadForm } from "@/components/resources/upload-form";
import { ResourceSearch } from "@/components/resources/resource-search";
import { ResourceTable } from "@/components/resources/resource-table";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { courseLevels, listCourseResources } from "@/lib/data/course-resources";
import { canManageCourseResources } from "@/lib/permissions";
import { isR2Configured } from "@/lib/r2";
import { getCatalogue } from "@/lib/programmes";
import { tagOptions } from "@/lib/resources/tag-options";
import { visibleInCourse } from "@/lib/resources/visibility";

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
  const [course, chapters, lessons, rows, levels, catalogue, libraryCount, myCourses] = await Promise.all([
    db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    db.select({ id: t.chapters.id, title: t.chapters.title }).from(t.chapters).where(eq(t.chapters.courseId, courseId)).orderBy(asc(t.chapters.position)),
    db.select({ id: t.lessons.id, title: t.lessons.title, chapterId: t.lessons.chapterId }).from(t.lessons).where(eq(t.lessons.courseId, courseId)).orderBy(asc(t.lessons.position)),
    listCourseResources(db, courseId, viewer),
    courseLevels(db, courseId),
    getCatalogue(),
    // How many admin Library files the AI can use for this course (teachers don't see or open them).
    db
      .select({ n: count() })
      .from(t.courseResources)
      .where(and(eq(t.courseResources.scope, "library"), eq(t.courseResources.status, "ready"), visibleInCourse("course_resources", courseId, null)))
      .get(),
    // The teacher's courses, for the upload form's Course choice (this one pre-selected).
    db
      .select({ id: t.courses.id, title: t.courses.title })
      .from(t.courseTeachers)
      .innerJoin(t.courses, eq(t.courses.id, t.courseTeachers.courseId))
      .where(eq(t.courseTeachers.teacherId, user.id))
      .orderBy(asc(t.courses.title)),
  ]);
  const tags = tagOptions(catalogue);
  if (!course) notFound();
  // A teacher's list holds only their own uploads (listCourseResources).
  const ready = rows.filter((r) => r.status === "ready").length;
  const mine = rows;
  const library = libraryCount?.n ?? 0;

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}`} className="hover:text-ink">← {course.title}</Link>
      </nav>
      <PageHeader
        title="Resources"
        description="Your own files for this course: upload, search and share them with your batches. The AI also uses the course library for you."
      />
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-semibold">Search</h2>
        {rows.length > 0 && (
          <p className="text-sm text-muted">
            {ready} of {rows.length} of your files ready ·{" "}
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

      <section className="mb-10 rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-xl font-semibold">Course library</h2>
        <p className="mt-1 text-sm text-muted">
          {library > 0
            ? `${library.toLocaleString("en-IN")} admin file${library === 1 ? "" : "s"} (textbooks, past papers, mark schemes and notes) for ${course.title}. `
            : `The admin hasn't added library files for ${course.title} yet. `}
          The AI uses them when you generate quizzes, tests, notes, slides, flashcards and lesson plans, and names them as sources (title, chapter, page). Only admins can open or download them.
        </p>
      </section>

      <section id="mine" className="scroll-mt-24">
        <div className="mb-3">
          <h2 className="font-display text-xl font-semibold">My resources</h2>
          <p className="text-sm text-muted">Only you and admins see these, and only your AI assistant uses them.</p>
        </div>
        <Card className="mb-4">
          <CourseUploadForm
            courseId={courseId}
            courses={myCourses.map((c) => ({ ...c, href: `/teach/courses/${c.id}/resources#upload` }))}
            chapters={chapters}
            lessons={lessons}
            levels={levels}
            storageReady={isR2Configured()}
          />
        </Card>
        {mine.length ? (
          <ResourceTable rows={mine} tags={tags} shareCourseId={courseId} />
        ) : (
          <EmptyState title="Nothing uploaded yet" body="Upload your notes, worksheets or past slides. Once a file is read, your AI assistant can use it." />
        )}
      </section>
    </>
  );
}
