import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Course" };

type Lesson = {
  id: string;
  title: string;
  kind: string;
  duration_sec: number | null;
  is_free_preview: boolean;
  position: number;
  completed: boolean;
};

type Chapter = {
  id: string;
  title: string;
  position: number;
  lessons: Lesson[];
};

export default async function CoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireRole("student");
  const supabase = await createClient();

  // Verify enrolment and fetch course
  const { data: course } = await supabase
    .from("courses")
    .select("id, title, subject, qualification_id, description")
    .eq("slug", slug)
    .eq("status", "published")
    .single();
  if (!course) notFound();

  const { data: enrolment } = await supabase
    .from("enrolments")
    .select("id")
    .eq("student_id", user.id)
    .eq("course_id", course.id)
    .single();
  if (!enrolment) notFound(); // not enrolled → 404 (no info leak)

  // Chapters and lessons
  const { data: chapters } = await supabase
    .from("chapters")
    .select("id, title, position, lessons(id, title, kind, duration_sec, is_free_preview, position)")
    .eq("course_id", course.id)
    .order("position")
    .order("position", { referencedTable: "lessons" });

  // Progress: which lessons has this student completed?
  const { data: progress } = await supabase
    .from("lesson_progress")
    .select("lesson_id")
    .eq("student_id", user.id)
    .eq("completed", true);
  const done = new Set((progress ?? []).map((p) => p.lesson_id as string));

  const chapterList: Chapter[] = (chapters ?? []).map((ch) => ({
    id: ch.id,
    title: ch.title,
    position: ch.position,
    lessons: ((ch.lessons as Lesson[] | null) ?? []).map((l) => ({
      ...l,
      completed: done.has(l.id),
    })),
  }));

  const totalLessons = chapterList.reduce((n, ch) => n + ch.lessons.length, 0);
  const completedLessons = chapterList.reduce((n, ch) => n + ch.lessons.filter((l) => l.completed).length, 0);
  const pct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  const kindLabel: Record<string, string> = { video: "Video", notes: "Notes", quiz: "Quiz", assignment: "Assignment" };

  // Published assessments for this student (RLS limits them to their batch), plus any already taken.
  const [{ data: assessments }, { data: attempts }] = await Promise.all([
    supabase.from("assessments").select("id, title, kind, chapter:chapters(title)").eq("course_id", course.id).order("published_at", { ascending: false }),
    supabase.from("assessment_attempts").select("assessment_id, grade:attempt_grades(final_score, final_max, published_at)").eq("student_id", user.id),
  ]);
  const attemptBy = new Map((attempts ?? []).map((t) => [t.assessment_id as string, t]));

  return (
    <>
      <PageHeader
        title={course.title}
        morph={`course-${slug}`}
        description={course.qualification_id ?? course.subject}
      />

      {/* Progress bar */}
      <div className="mb-8 rounded-2xl border border-line bg-surface p-5">
        <div className="mb-2 flex justify-between text-sm">
          <span className="font-medium">{completedLessons} / {totalLessons} lessons complete</span>
          <span className="font-semibold text-brand-strong">{pct}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Chapter list */}
      <div className="space-y-6">
        {chapterList.map((ch) => (
          <div key={ch.id} className="rounded-2xl border border-line bg-surface">
            <h2 className="border-b border-line px-5 py-4 font-semibold">{ch.title}</h2>
            <ul className="divide-y divide-line">
              {ch.lessons.map((l) => (
                <li key={l.id}>
                  <Link
                    href={`/learn/courses/${slug}/lessons/${l.id}`}
                    className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-line/30"
                  >
                    {/* Completion dot */}
                    <span
                      className={`size-2.5 shrink-0 rounded-full ${l.completed ? "bg-brand" : "border-2 border-line bg-surface"}`}
                      aria-label={l.completed ? "Completed" : "Not completed"}
                    />
                    <span className="flex-1 text-sm font-medium">{l.title}</span>
                    <span className="text-xs text-muted">{kindLabel[l.kind] ?? l.kind}</span>
                    {l.duration_sec && (
                      <span className="text-xs text-muted tabular-nums">
                        {Math.round(l.duration_sec / 60)} min
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {assessments && assessments.length > 0 && (
        <div className="mt-6 rounded-2xl border border-line bg-surface">
          <h2 className="border-b border-line px-5 py-4 font-semibold">Assessments</h2>
          <ul className="divide-y divide-line">
            {assessments.map((a) => {
              const t = attemptBy.get(a.id as string);
              const chapter = Array.isArray(a.chapter) ? a.chapter[0] : (a.chapter as { title: string } | null);
              return (
                <li key={a.id}>
                  <Link href={`/learn/courses/${slug}/assessments/${a.id}`} className="flex items-center gap-3 px-5 py-3.5 transition hover:bg-line/30">
                    <span className="flex-1 text-sm font-medium">{a.title}</span>
                    <span className="text-xs text-muted hidden sm:inline">{chapter?.title}</span>
                    <span className="text-xs text-muted">{a.kind === "test" ? "Test" : "Quiz"}</span>
                    <span className={`text-xs font-semibold ${t ? "text-brand-strong" : "text-muted"}`}>
                      {t ? resultLabel(t.grade) : "Not taken"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}

type PublishedGrade = { final_score: number; final_max: number; published_at: string | null };

/** The mark once the teacher has published it (RLS hides unpublished grades). */
function resultLabel(grade: unknown): string {
  const g = (Array.isArray(grade) ? grade[0] : grade) as PublishedGrade | null | undefined;
  return g?.published_at ? `${Number(g.final_score)} / ${Number(g.final_max)}` : "Submitted · results pending";
}
