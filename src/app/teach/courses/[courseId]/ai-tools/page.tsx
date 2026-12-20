import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { isAiConfigured } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { catalogueEntry } from "@/lib/content/catalogue";
import { createClient } from "@/lib/supabase/server";
import { GenerationView, type Generation } from "./generation-view";
import { ToolForms } from "./tool-forms";

export const metadata: Metadata = { title: "AI teaching tools" };

const KIND_LABEL: Record<string, string> = { lesson_plan: "Lesson plan", slides: "Slide outline", worksheet: "Worksheet", flashcards: "Flashcards" };

export default async function AiToolsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { courseId } = await params;
  const { view } = await searchParams;
  const user = await requireRole("teacher");
  const supabase = await createClient();

  const { data: ct } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!ct) notFound();

  const [{ data: course }, { data: chapters }, { data: generations }] = await Promise.all([
    supabase.from("courses").select("title, qualification_id").eq("id", courseId).single(),
    supabase
      .from("chapters")
      .select("id, title, lessons(id, title)")
      .eq("course_id", courseId)
      .order("position")
      .order("position", { referencedTable: "lessons" }),
    supabase
      .from("teacher_generations")
      .select("id, kind, input, output, created_at, lesson:lessons(title)")
      .eq("course_id", courseId)
      .eq("teacher_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const sections = (chapters ?? []).map((ch) => ({
    id: ch.id as string,
    title: ch.title as string,
    lessons: ((ch.lessons as { id: string; title: string }[] | null) ?? []),
  }));
  const list = (generations ?? []) as unknown as (Generation & { lesson: { title: string } | { title: string }[] | null })[];
  const selected = list.find((g) => g.id === view) ?? null;
  const level = (course?.qualification_id && catalogueEntry(course.qualification_id)?.name) || "Economics";

  return (
    <>
      <PageHeader title="AI teaching tools" description={course?.title ?? ""} />
      <ToolForms courseId={courseId} sections={sections} level={level} aiReady={isAiConfigured()} />

      {selected && (
        <section className="mt-8">
          <GenerationView generation={selected} />
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 font-semibold">Saved ({list.length})</h2>
        {list.length === 0 ? (
          <p className="text-sm text-muted">Nothing generated yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
            {list.map((g) => {
              const lesson = Array.isArray(g.lesson) ? g.lesson[0] : g.lesson;
              const what = g.kind === "lesson_plan" ? `${(g.input as { topic?: string }).topic ?? ""} · ${(g.input as { minutes?: number }).minutes ?? ""} min` : (lesson?.title ?? "");
              return (
                <li key={g.id}>
                  <Link
                    href={`/teach/courses/${courseId}/ai-tools?view=${g.id}`}
                    className={`flex flex-wrap justify-between gap-2 px-5 py-3 text-sm transition hover:bg-line/30 ${g.id === view ? "bg-line/30" : ""}`}
                  >
                    <span><span className="font-medium">{KIND_LABEL[g.kind]}</span> <span className="text-muted">· {what}</span></span>
                    <span className="text-xs text-muted">{new Date(g.created_at).toLocaleString()}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
