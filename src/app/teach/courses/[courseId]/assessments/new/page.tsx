import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { isAiConfigured } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { asc, eq } from "drizzle-orm";
import { getDb, t as T } from "@/db";
import { teaches } from "@/lib/permissions";
import { chaptersWithLessons } from "@/lib/data/courses";
import { GenerateForm } from "./generate-form";

export const metadata: Metadata = { title: "New assessment" };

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
  const db = getDb();
  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const [chapters, batches, bodies] = await Promise.all([
    chaptersWithLessons(db, courseId),
    db.select({ id: T.batches.id, name: T.batches.name }).from(T.batches).where(eq(T.batches.courseId, courseId)).orderBy(asc(T.batches.name)),
    db.select({ id: T.lessons.id, body: T.lessons.body }).from(T.lessons).where(eq(T.lessons.courseId, courseId)),
  ]);
  const bodyBy = new Map(bodies.map((b) => [b.id, b.body]));

  const sections = chapters.map((ch) => ({
    id: ch.id,
    title: ch.title,
    lessons: ch.lessons.map((c) => ({ ...c, body: bodyBy.get(c.id) ?? null })).map((l) => ({
      id: l.id,
      title: l.title,
      kind: l.kind,
      hasText: (l.body ?? "").replace(/<[^>]+>/g, "").trim().length > 0,
    })),
  }));

  return (
    <>
      <PageHeader title="New assessment" description="Generate questions from the lessons you pick, or create an empty draft and write the questions yourself. Either way it stays a draft until you publish it." />
      <GenerateForm
        courseId={courseId}
        sections={sections}
        batches={(batches ?? []) as { id: string; name: string }[]}
        aiReady={isAiConfigured()}
        initialChapterId={sections.some((s) => s.id === chapter) ? chapter! : (sections[0]?.id ?? "")}
      />
    </>
  );
}
