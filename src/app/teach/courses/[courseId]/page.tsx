import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { PageHeader, StatCard } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { getCatalogue } from "@/lib/programmes";
import { courseContext } from "@/lib/course-label";
import { teaches } from "@/lib/permissions";
import { teacherRoster } from "@/lib/data/roster";
import { AssistantForm } from "./assistant/assistant-form";
import { generateLabel, loadAiSection } from "./assistant/ai-section";
import { isAiGeneration } from "@/lib/ai-mode";
import { DraftEditor } from "./assistant/draft-editor";
import { AskPanel } from "./ask-panel";

export const metadata: Metadata = { title: "Course" };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-line text-muted",
  review: "bg-amber-100 text-amber-700",
  published: "bg-brand/10 text-brand-strong",
  archived: "bg-line text-muted",
};

export default async function TeacherCourse({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ ask?: string }>;
}) {
  const [{ courseId }, { ask }] = await Promise.all([params, searchParams]);
  const user = await requireRole("teacher");
  const db = getDb();

  // Only a teacher assigned to this course.
  if (!(await teaches(db, { id: user.id, role: user.role }, courseId))) notFound();
  const course = await db
    .select({ title: t.courses.title, status: t.courses.status, subject: t.courses.subject, offeringId: t.courses.offeringId, level: t.courses.level })
    .from(t.courses)
    .where(eq(t.courses.id, courseId))
    .get();
  if (!course) notFound();

  const [{ students, lessons }, asks] = await Promise.all([
    teacherRoster(db, user.id, courseId),
    loadAiSection(db, user.id, courseId, ["ask"], ask, { limit: 8 }),
  ]);
  const shown = students;

  const waiting = shown.reduce((n, s) => n + s.waitingDoubts, 0);
  const toGrade = shown.reduce((n, s) => n + s.toGrade, 0);
  const avgProgress = shown.length && lessons ? Math.round((100 * shown.reduce((n, s) => n + s.completed, 0)) / (shown.length * lessons)) : null;
  const base = `/teach/courses/${courseId}`;

  // Every feature lives in exactly one of these; each tool has "Generate with AI" (or, without AI, "Build from your files").
  const ai = isAiGeneration();
  const gen = generateLabel(ai);
  const actions = [
    { href: `${base}/content`, label: "Content", note: "Chapters, lessons and publishing" },
    { href: `${base}/quizzes`, label: "Quizzes", note: `Quizzes, tests and assessments · ${gen}` },
    { href: `${base}/slides`, label: "Slides", note: `Lesson decks, PowerPoint export · ${gen}` },
    { href: `${base}/flashcards`, label: "Flashcards", note: `Revision sets for students · ${gen}` },
    { href: `${base}/notes`, label: "Notes", note: `Study notes for the course · ${gen}` },
    { href: `${base}/lesson-plans`, label: "Lesson planner", note: `Objectives, activities, homework · ${gen}` },
    { href: `${base}/resources`, label: "Resources", note: ai ? "Library books and your own files the AI works from" : "Library books, past papers and your own files" },
    { href: `/teach/grading?course=${courseId}`, label: "Grading", note: toGrade ? `${toGrade} waiting from your students` : "Nothing waiting" },
    { href: `/teach/doubts?course=${courseId}`, label: "Doubts", note: waiting ? `${waiting} waiting for your answer` : "All answered" },
  ];
  const when = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/teach/courses" className="hover:text-ink">← My courses</Link>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title={course.title} description={courseContext(await getCatalogue(), course) || course.subject} />
        <div className="flex shrink-0 items-center gap-3">
          <span className={`mt-2 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[course.status] ?? ""}`}>
            {course.status}
          </span>
          <AskPanel defaultOpen={Boolean(asks.view)} ai={asks.ai}>
            <AssistantForm
              courseId={courseId}
              chapters={asks.ctx.chapters}
              lessons={asks.ctx.lessons}
              books={asks.ctx.books}
              subject={asks.ctx.subject}
              levels={asks.ctx.levels}
              papers={[]}
              aiReady
              hasResources={asks.hasResources}
              left={1}
              tools={["ask"]}
              returnTo={base}
              compact
            />
            {asks.view && (
              <div className="mt-6 border-t border-line pt-6">
                <DraftEditor key={asks.view.id} courseId={courseId} draft={asks.view} chapters={asks.ctx.chapters} author={asks.author} returnTo={base} />
              </div>
            )}
            {asks.drafts.length > 0 && (
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Recent questions</h3>
                <ul className="space-y-1">
                  {asks.drafts.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`${base}?ask=${d.id}`}
                        scroll={false}
                        aria-current={d.id === asks.view?.id ? "page" : undefined}
                        className={`block rounded-xl px-3 py-2 text-sm transition-colors duration-[var(--dur-ui)] ${d.id === asks.view?.id ? "bg-brand/10" : "hover:bg-surface"}`}
                      >
                        <span className="line-clamp-2">{d.title}</span>
                        <span className="text-xs text-muted">{when(d.createdAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </AskPanel>
        </div>
      </div>

      <ul className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {actions.map((a, i) => (
          <li key={a.href} className="rise-in" style={{ "--i": i } as React.CSSProperties}>
            <Link
              href={a.href}
              className="lift group flex h-full flex-col rounded-2xl border border-line bg-surface px-4 py-3.5 transition-colors hover:border-brand-strong/40"
            >
              <span className="font-semibold">
                {a.label}
                <span aria-hidden className="ml-1 inline-block transition-transform duration-200 ease-out group-hover:translate-x-0.5">→</span>
              </span>
              <span className="mt-0.5 text-xs text-muted">{a.note}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Your students" value={shown.length} index={0} />
        <StatCard label="Average progress" value={avgProgress == null ? "—" : `${avgProgress}%`} note={`${lessons} lesson${lessons === 1 ? "" : "s"} in the course`} index={1} />
        <StatCard label="Unanswered doubts" value={waiting} index={2} />
        <StatCard label="To grade" value={toGrade} index={3} />
      </div>

      <p className="text-sm text-muted">
        {students.length === 0 ? "No students in your batches yet." : `${students.length} student${students.length === 1 ? "" : "s"} in your batches.`}{" "}
        <Link href={`/teach/students?course=${courseId}`} className="font-semibold text-brand-strong hover:underline">
          See them in Enrolled students <span aria-hidden>→</span>
        </Link>
      </p>
    </>
  );
}
