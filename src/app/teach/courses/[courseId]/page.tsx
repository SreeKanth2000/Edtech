import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AddChapterForm } from "./add-chapter-form";
import { AddLessonForm } from "./add-lesson-form";
import { PublishToggle } from "./publish-toggle";

export const metadata: Metadata = { title: "Course builder" };

export default async function CourseBuilder({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await requireRole("teacher");
  const supabase = await createClient();

  // Confirm this teacher is assigned to this course
  const { data: ct } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .single();
  if (!ct) notFound();

  const { data: course } = await supabase
    .from("courses")
    .select("id, title, status, qualification_id, subject, description")
    .eq("id", courseId)
    .single();
  if (!course) notFound();

  const { data: chapters } = await supabase
    .from("chapters")
    .select("id, title, position, lessons(id, title, kind, duration_sec, position)")
    .eq("course_id", courseId)
    .order("position")
    .order("position", { referencedTable: "lessons" });

  const kindLabel: Record<string, string> = { video: "Video", notes: "Notes", quiz: "Quiz", assignment: "Assignment" };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader
          title={course.title}
          description={course.qualification_id ?? course.subject}
        />
        <PublishToggle courseId={courseId} status={course.status} />
      </div>

      <nav className="mb-6 flex flex-wrap gap-4 text-sm font-semibold">
        <Link href={`/teach/courses/${courseId}/assessments`} className="text-brand-strong hover:underline">Assessments</Link>
        <Link href={`/teach/courses/${courseId}/batches`} className="text-brand-strong hover:underline">Batches</Link>
        <Link href={`/teach/courses/${courseId}/ai-tools`} className="text-brand-strong hover:underline">AI teaching tools</Link>
      </nav>

      {/* Chapters */}
      <div className="space-y-6">
        {(chapters ?? []).map((ch) => (
          <div key={ch.id} className="rounded-2xl border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
              <h2 className="font-semibold">{ch.title}</h2>
              <Link
                href={`/teach/courses/${courseId}/assessments/new?chapter=${ch.id}`}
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
        <AddChapterForm courseId={courseId} nextPosition={(chapters ?? []).length} />
      </div>
    </>
  );
}
