import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { requireRole } from "@/lib/auth";
import { getDb, t } from "@/db";
import { getCatalogue } from "@/lib/programmes";
import { courseContext } from "@/lib/course-label";
import { teaches } from "@/lib/permissions";
import { teacherRoster } from "@/lib/data/roster";
import { chatSuggestions } from "@/lib/chat/suggestions";
import { loadAiSection } from "./assistant/ai-section";
import { ChatWorkspace } from "./chat/chat-workspace";
import { courseTabCounts } from "@/lib/data/badges";
import { loadChat, recentTools, shareTargets } from "./chat/data";

export const metadata: Metadata = { title: "Course" };

const STATUS_STYLE: Record<string, string> = {
  draft: "bg-line text-muted",
  review: "bg-amber-100 text-amber-700",
  published: "bg-brand/10 text-brand-strong",
  archived: "bg-line text-muted",
};

/**
 * A teacher's course: one chat that makes quizzes, assessments, flashcards,
 * notes, slides and lesson plans from the course's question bank and
 * resources, beside a map of its units and lessons. Old "Generate" links
 * arrive here with ?prompt= (and ?chapter= / ?lesson=) to fill the chatbox.
 */
export default async function TeacherCourse({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ prompt?: string; chapter?: string; lesson?: string }>;
}) {
  const [{ courseId }, q] = await Promise.all([params, searchParams]);
  const user = await requireRole("teacher");
  const db = getDb();
  const actor = { id: user.id, role: user.role };

  // Only a teacher assigned to this course.
  if (!(await teaches(db, actor, courseId))) notFound();
  const course = await db
    .select({ title: t.courses.title, status: t.courses.status, subject: t.courses.subject, offeringId: t.courses.offeringId, level: t.courses.level })
    .from(t.courses)
    .where(eq(t.courses.id, courseId))
    .get();
  if (!course) notFound();

  const [{ students, lessons }, ai, history, batches, recent, catalogue] = await Promise.all([
    teacherRoster(db, user.id, courseId),
    loadAiSection(db, user.id, courseId, ["ask"], undefined, { limit: 1 }),
    loadChat(db, courseId, user.id),
    shareTargets(db, courseId, user.id),
    recentTools(db, courseId, user.id),
    getCatalogue(),
  ]);
  const { ctx } = ai;

  const waiting = students.reduce((n, s) => n + s.waitingDoubts, 0);
  const toGrade = students.reduce((n, s) => n + s.toGrade, 0);
  const avgProgress = students.length && lessons ? Math.round((100 * students.reduce((n, s) => n + s.completed, 0)) / (students.length * lessons)) : null;
  const base = `/teach/courses/${courseId}`;

  const tabs = await courseTabCounts(db, user.id, courseId);
  const sections = [
    { href: `${base}/content`, label: "Content" },
    { href: `${base}/tests`, label: "Tests/Assessments", count: tabs.quizzes },
    { href: `${base}/slides`, label: "Slides", count: tabs.slides },
    { href: `${base}/flashcards`, label: "Flashcards", count: tabs.flashcards },
    { href: `${base}/notes`, label: "Notes", count: tabs.notes },
    { href: `${base}/lesson-plans`, label: "Lesson planner", count: tabs.lessonPlans },
    { href: `${base}/resources`, label: "Resources" },
    { href: `/teach/grading?course=${courseId}`, label: "Grading", count: toGrade },
    { href: `/teach/doubts?course=${courseId}`, label: "Doubts", count: waiting },
    { href: `/teach/students?course=${courseId}`, label: "Enrolled students", count: students.length, quiet: true },
  ];

  // What the chat can do right now: AI requests left, or why it builds results without AI.
  const { allowance, aiReady } = ai;
  const paused = ai.ai && (!aiReady || !allowance.gate.ok);
  const status: { tone: "ok" | "warn"; text: string; link?: { href: string; label: string } } = !ai.hasResources
    ? { tone: "warn", text: "No course resources yet, so only the question bank can be used.", link: { href: `${base}/resources`, label: "Upload a textbook or notes" } }
    : !ai.ai
      ? { tone: "ok", text: "Results are put together from the question bank and your course files, without AI." }
      : paused
        ? {
            tone: "warn",
            text: `${
              !aiReady
                ? "AI isn't set up yet."
                : !allowance.gate.ok && allowance.gate.reason === "credits"
                  ? "AI is paused: the AI account is out of credits."
                  : !allowance.gate.ok && (allowance.gate.reason === "budget" || allowance.gate.reason === "total_budget" || allowance.gate.reason === "daily_budget")
                    ? "AI is paused: the AI budget is used up for now."
                    : "You've reached your AI request limit for now."
            } Results are built from the question bank and your files instead.`,
          }
        : { tone: "ok", text: `${allowance.dayLeft} AI request${allowance.dayLeft === 1 ? "" : "s"} left today · ${allowance.monthLeft} of ${allowance.monthLimit} this month` };

  // ?chapter= / ?lesson= from old links: pre-select that part of the map.
  const lesson = q.lesson ? ctx.lessons.find((l) => l.id === q.lesson) : undefined;
  const chapter = lesson ? lesson.chapterId : ctx.chapters.find((c) => c.id === q.chapter)?.id;
  const prefill = {
    prompt: (q.prompt ?? "").slice(0, 300),
    scope: chapter ? { chapterId: chapter, lessonId: lesson?.id ?? null } : null,
  };

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href="/teach/courses" className="hover:text-ink">
          ← My courses
        </Link>
      </nav>
      <header className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="chat-title-in font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{course.title}</h1>
            <p className="rise-in mt-1 text-muted" style={{ "--i": 1 } as React.CSSProperties}>
              {courseContext(catalogue, course) || course.subject}
            </p>
          </div>
          <span className={`rise-in mt-2 shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_STYLE[course.status] ?? ""}`}>{course.status}</span>
        </div>

        <nav aria-label="Course sections" className="mt-5 -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
          {sections.map((s, i) => (
            <Link
              key={s.href}
              href={s.href}
              className="chat-chip-in chat-press inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap hover:border-brand-strong/40"
              style={{ "--i": i + 2 } as React.CSSProperties}
            >
              {s.label}
              {s.count ? (
                <span className={`rounded-full px-1.5 text-xs ${s.quiet ? "bg-line text-muted" : "bg-coral/20 text-ink"}`}>{s.count}</span>
              ) : null}
            </Link>
          ))}
        </nav>
        <p className="rise-in mt-3 text-sm text-muted" style={{ "--i": 3 } as React.CSSProperties}>
          {students.length} student{students.length === 1 ? "" : "s"} in your batches
          {avgProgress != null && ` · ${avgProgress}% average progress over ${lessons} lesson${lessons === 1 ? "" : "s"}`}
        </p>
      </header>

      <ChatWorkspace
        courseId={courseId}
        chapters={ctx.chapters}
        lessons={ctx.lessons}
        books={ctx.books}
        initialMessages={history}
        initialSuggestions={chatSuggestions(ctx, recent, history.length)}
        batches={batches}
        status={status}
        prefill={prefill}
      />
    </>
  );
}
