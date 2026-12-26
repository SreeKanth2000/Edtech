import type { Metadata } from "next";
import Link from "@/components/app-link";
import { chatHref } from "../chat/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { chaptersWithLessons } from "@/lib/data/courses";
import { teaches } from "@/lib/permissions";
import { AddChapterForm } from "../add-chapter-form";
import { AddLessonForm } from "../add-lesson-form";
import { PublishToggle } from "../publish-toggle";

export const metadata: Metadata = { title: "Course content" };

export default async function CourseBuilder({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await requireRole("teacher");
  const db = getDb();

  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const course = await db
    .select({ id: t.courses.id, title: t.courses.title, status: t.courses.status, qualification_id: t.courses.qualificationId, subject: t.courses.subject, description: t.courses.description })
    .from(t.courses)
    .where(eq(t.courses.id, courseId))
    .get();
  if (!course) notFound();

  const chapters = await chaptersWithLessons(db, courseId);

  const kindLabel: Record<string, string> = { video: "Video", notes: "Notes", quiz: "Quiz", assignment: "Assignment" };

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}`} className="hover:text-ink">← {course.title}</Link>
      </nav>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Course content" description={`${course.title} · chapters and lessons`} />
        <PublishToggle courseId={courseId} status={course.status} />
      </div>

      {/* Chapters */}
      <div className="space-y-6">
        {(chapters ?? []).map((ch) => (
          <div key={ch.id} className="rounded-2xl border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <h2 className="font-semibold">{ch.title}</h2>
              <Link
                href={chatHref(courseId, "test", { chapter: ch.id })}
                className="text-xs font-semibold text-brand-strong hover:underline"
              >
                Generate assessment
              </Link>
            </div>
            <ul className="divide-y divide-line">
              {((ch.lessons as { id: string; title: string; kind: string; duration_sec: number | null; position: number }[] | null) ?? []).map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="flex-1 text-sm font-medium">{l.title}</span>
                  <span className="text-xs text-muted">{kindLabel[l.kind] ?? l.kind}</span>
                  {l.duration_sec && (
                    <span className="text-xs text-muted tabular-nums">{Math.round(l.duration_sec / 60)} min</span>
                  )}
                  <Link
                    href={`/teach/courses/${courseId}/lessons/${l.id}`}
                    className="text-xs font-semibold text-brand-strong hover:underline"
                  >
                    Edit
                  </Link>
                </li>
              ))}
            </ul>
            <div className="border-t border-line px-5 py-4">
              <AddLessonForm courseId={courseId} chapterId={ch.id} />
            </div>
          </div>
        ))}
      </div>

      {/* Add chapter */}
      <div className="mt-6 rounded-2xl border border-dashed border-line p-5">
        <p className="mb-3 text-sm font-semibold text-muted">Add a chapter</p>
        <AddChapterForm courseId={courseId} />
      </div>
    </>
  );
}
