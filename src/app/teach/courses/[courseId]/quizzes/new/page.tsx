import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/app-shell";
import { getDb, t as T } from "@/db";
import { isAssessmentKind } from "@/lib/assessment-kinds";
import { requireRole } from "@/lib/auth";
import { teaches } from "@/lib/permissions";
import { NewQuizForm } from "./new-quiz-form";

export const metadata: Metadata = { title: "New quiz" };

export default async function NewQuizPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ chapter?: string; kind?: string }>;
}) {
  const [{ courseId }, { chapter, kind }] = await Promise.all([params, searchParams]);
  const user = await requireRole("teacher");
  const db = getDb();
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const [sections, batches] = await Promise.all([
    db.select({ id: T.chapters.id, title: T.chapters.title }).from(T.chapters).where(eq(T.chapters.courseId, courseId)).orderBy(asc(T.chapters.position)),
    db.select({ id: T.batches.id, name: T.batches.name }).from(T.batches).where(and(eq(T.batches.courseId, courseId), eq(T.batches.teacherId, user.id))).orderBy(asc(T.batches.number)),
  ]);

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}/quizzes`} className="hover:text-ink">← Quizzes</Link>
      </nav>
      <PageHeader
        title="New quiz"
        description="Start an empty quiz, test or assessment and write the questions yourself. To have questions written from your resources, use Generate with AI on the Quizzes page."
      />
      <NewQuizForm
        courseId={courseId}
        sections={sections}
        batches={batches}
        initialChapterId={sections.some((s) => s.id === chapter) ? chapter! : (sections[0]?.id ?? "")}
        initialKind={isAssessmentKind(kind) ? kind : "quiz"}
        initialBatchId={batches.length === 1 ? batches[0].id : ""}
      />
    </>
  );
}
