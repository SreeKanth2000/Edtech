import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/app-shell";
import { getDb, t } from "@/db";
import { requireRole } from "@/lib/auth";
import { bankCounts, bankScope, subjectNames } from "@/lib/bank/scope";
import { courseContext } from "@/lib/course-label";
import { teaches } from "@/lib/permissions";
import { getCatalogue } from "@/lib/programmes";
import { PaperMaker, type MakerSetup } from "./paper-maker";

export const metadata: Metadata = { title: "Paper maker" };

/**
 * Paper maker: builds a quiz, test or assessment from the question bank (past
 * papers and MCQ files read from the Resource Library). No AI.
 */
export default async function PaperMakerPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await requireRole("teacher");
  const db = getDb();
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();

  const [course, chapters, batches, scope, cat] = await Promise.all([
    db.select({ title: t.courses.title, offeringId: t.courses.offeringId, level: t.courses.level, subject: t.courses.subject }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
    db.select({ id: t.chapters.id, title: t.chapters.title }).from(t.chapters).where(eq(t.chapters.courseId, courseId)).orderBy(asc(t.chapters.position)),
    db.select({ id: t.batches.id, name: t.batches.name }).from(t.batches).where(and(eq(t.batches.courseId, courseId), eq(t.batches.teacherId, user.id))).orderBy(asc(t.batches.number)),
    bankScope(db, user.id, courseId),
    getCatalogue(),
  ]);
  if (!course) notFound();
  const [counts, subjects] = await Promise.all([bankCounts(db, scope), subjectNames(db, scope.allowedSubjects)]);

  const offering = cat.offerings.find((o) => o.id === course.offeringId) ?? null;
  const programme = cat.programmes.find((p) => p.id === offering?.programmeId)?.name ?? null;
  const subject = cat.subjects.find((s) => s.id === offering?.subjectId)?.name ?? null;
  const levels = offering?.levels ?? [];
  const setup: MakerSetup = {
    courseId,
    courseTitle: course.title,
    context: courseContext(cat, course),
    programme,
    subject,
    programmes: Object.fromEntries(cat.programmes.map((p) => [p.id, p.name])),
    subjects: Object.fromEntries(subjects.map((s) => [s.id, s.name])),
    levels: levels.map((l) => ({ key: l.key, label: l.label, papers: (l.papers ?? []).map((p) => ({ name: p.name, format: p.format, duration: p.duration, marks: p.marks })) })),
    initialLevel: course.level ?? (levels.length === 1 ? levels[0].key : null),
    topics: offering?.topics?.length ? offering.topics : chapters.map((c) => c.title.replace(/^Unit \d+:\s*/, "")),
    chapters,
    batches,
    bank: counts,
  };

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/teach/courses/${courseId}/quizzes`} className="hover:text-ink">← Quizzes · {course.title}</Link>
      </nav>
      <PageHeader
        title="Paper maker"
        description={`Build a quiz, test or assessment for ${setup.context || course.title} from real past-paper questions in the question bank. Pick filters or type a request, then swap, edit and reorder before you save, share or export.`}
      />
      <PaperMaker setup={setup} />
    </>
  );
}
