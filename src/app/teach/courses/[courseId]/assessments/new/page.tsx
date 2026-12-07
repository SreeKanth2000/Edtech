import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { GenerateForm } from "./generate-form";

export const metadata: Metadata = { title: "Generate assessment" };

export default async function NewAssessmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ chapter?: string }>;
}) {
  const { courseId } = await params;
  const { chapter } = await searchParams;
  const user = await requireRole("teacher");
  const supabase = await createClient();

  const { data: ct } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!ct) notFound();

  const [{ data: chapters }, { data: batches }] = await Promise.all([
    supabase
      .from("chapters")
      .select("id, title, lessons(id, title, kind, body)")
      .eq("course_id", courseId)
      .order("position")
      .order("position", { referencedTable: "lessons" }),
    supabase.from("batches").select("id, name").eq("course_id", courseId).order("name"),
  ]);

  const sections = (chapters ?? []).map((ch) => ({
    id: ch.id as string,
    title: ch.title as string,
    lessons: ((ch.lessons as { id: string; title: string; kind: string; body: string | null }[] | null) ?? []).map((l) => ({
      id: l.id,
      title: l.title,
      kind: l.kind,
      hasText: (l.body ?? "").replace(/<[^>]+>/g, "").trim().length > 0,
    })),
  }));

  return (
    <>
      <PageHeader title="Generate assessment" description="Questions are written only from the lessons you pick and saved as a draft for you to review." />
      <GenerateForm
        courseId={courseId}
        sections={sections}
        batches={(batches ?? []) as { id: string; name: string }[]}
        initialChapterId={sections.some((s) => s.id === chapter) ? chapter! : (sections[0]?.id ?? "")}
      />
    </>
  );
}
