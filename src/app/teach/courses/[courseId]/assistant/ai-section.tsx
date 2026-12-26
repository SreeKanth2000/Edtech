import "server-only";
import { sourcesForViewer } from "@/lib/resources/source-view";
import Link from "@/components/app-link";
import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { EmptyState } from "@/components/app-shell";
import { t, type Db } from "@/db";
import type { AiTool, DraftContent } from "@/lib/ai-course";
import { isAiConfigured } from "@/lib/ai";
import { isAiGeneration } from "@/lib/ai-mode";
import { aiUsageNow, checkAiGate, getAiSettings, teacherMonthlyLimit } from "@/lib/ai-budget";
import { visibleInCourse } from "@/lib/resources/visibility";
import { AssistantForm } from "./assistant-form";
import { courseAiContext } from "./context";
import { DraftEditor, type DraftView } from "./draft-editor";
import { GeneratePanel } from "./generate-panel";
import { TOOL_INFO } from "./tools";

const when = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/**
 * Everything a course section needs for its AI tools (Quizzes, Slides,
 * Flashcards, Notes, Lesson planner, the Ask panel): the course context, how
 * much material the assistant can use, the teacher's allowance, and this
 * section's drafts (with the open one).
 */
export async function loadAiSection(
  db: Db,
  teacherId: string,
  courseId: string,
  tools: AiTool[],
  draftId: string | undefined,
  opts: { unsavedOnly?: boolean; limit?: number } = {},
) {
  const D = t.aiDrafts;
  const where = and(eq(D.courseId, courseId), inArray(D.tool, tools), opts.unsavedOnly ? isNull(D.assessmentId) : undefined);
  const [ctx, [ready], allowance, drafts] = await Promise.all([
    courseAiContext(db, courseId, teacherId),
    db
      .select({ n: count() })
      .from(t.courseResources)
      // Exactly what the assistant can search: the course's (and tagged) library books plus this teacher's own files.
      .where(and(eq(t.courseResources.status, "ready"), visibleInCourse("course_resources", courseId, { id: teacherId, admin: false }))),
    (async () => {
      const settings = await getAiSettings(db);
      const [use, monthLimit, gate] = await Promise.all([aiUsageNow(db, teacherId), teacherMonthlyLimit(db, teacherId, settings), checkAiGate(db, teacherId)]);
      return { monthLeft: Math.max(0, monthLimit - use.teacherMonth), monthLimit, dayLeft: Math.max(0, settings.teacherDailyRequests - use.teacherDay), gate };
    })(),
    db
      .select({ id: D.id, tool: D.tool, title: D.title, status: D.status, createdAt: D.createdAt, author: t.profiles.fullName })
      .from(D)
      .leftJoin(t.profiles, eq(t.profiles.id, D.createdBy))
      .where(where)
      .orderBy(desc(D.createdAt))
      .limit(opts.limit ?? 60),
  ]);
  const open = draftId ? await db.select().from(D).where(and(eq(D.id, draftId), eq(D.courseId, courseId), inArray(D.tool, tools))).get() : undefined;
  const view: DraftView | null = open
    ? {
        id: open.id,
        tool: open.tool,
        title: open.title,
        status: open.status,
        content: open.content as DraftContent,
        sources: sourcesForViewer(open.sources),
        assessmentId: open.assessmentId,
        chapterId: open.chapterId,
        createdBy: open.createdBy,
        createdAt: open.createdAt.toISOString(),
        notice: typeof (open.options as { notice?: unknown } | null)?.notice === "string" ? (open.options as { notice: string }).notice : null,
      }
    : null;
  const author = open ? (drafts.find((d) => d.id === open.id)?.author ?? null) : null;
  const ai = isAiGeneration();
  return { ctx, hasResources: (ready?.n ?? 0) > 0, allowance, drafts, view, author, ai, aiReady: ai ? isAiConfigured() : true };
}

/** The button that opens a section's generator: "Generate with AI", or without AI "Build from your files". */
export const generateLabel = (ai: boolean) => (ai ? "Generate with AI" : "Build from your files");

export type AiSectionData = Awaited<ReturnType<typeof loadAiSection>>;

/** The "Generate with AI" button and form for a section's tools. */
export function AiGenerate({
  courseId,
  data,
  tools,
  returnTo,
  defaultOpen,
  chapterId,
}: {
  courseId: string;
  data: AiSectionData;
  tools: AiTool[];
  returnTo: string;
  defaultOpen?: boolean;
  /** Pre-selects this chapter in the form. */
  chapterId?: string;
}) {
  const { ctx, allowance, aiReady, ai } = data;
  // Without AI, quizzes and tests come from the question bank, so files aren't needed for them.
  const hasResources = data.hasResources || tools.every((x) => x === "quiz" || x === "test");
  const paused = ai && (!aiReady || !allowance.gate.ok);
  return (
    <GeneratePanel defaultOpen={defaultOpen} label={generateLabel(ai)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {ai
            ? tools.some((x) => x === "quiz" || x === "test")
              ? "Past-paper questions from the question bank first; the AI writes the rest from this course's resources, with sources. Saved as a draft for you to check."
              : "Written only from this course's resources, with sources. Saved as a draft for you to check."
            : "Put together from this course's files and the question bank, with file and page for every part. No AI. Saved as a draft for you to check and edit."}
        </p>
        {ai && !paused && (
          <p className="rounded-full bg-line/60 px-3 py-1 text-xs font-semibold text-muted" title={`${allowance.dayLeft} left in the last 24 hours`}>
            {allowance.monthLeft} of {allowance.monthLimit} AI requests left this month
          </p>
        )}
      </div>
      {paused && (
        <p className="mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          {!aiReady
            ? "AI isn't set up yet (no Claude API key on the server)."
            : !allowance.gate.ok && allowance.gate.reason === "credits"
              ? "AI is paused: the AI account is out of credits."
              : !allowance.gate.ok && allowance.gate.reason === "budget"
                ? "AI is paused: this month's AI budget is used up."
                : "You've reached your AI request limit for now."}{" "}
          You can still generate: drafts are built from the question bank and your course files, without AI.
        </p>
      )}
      {!hasResources && (
        <p className="mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          The assistant needs material to work from.{" "}
          <Link href={`/teach/courses/${courseId}/resources`} className="font-semibold underline">
            Upload a textbook, notes or slides
          </Link>{" "}
          first.
        </p>
      )}
      <AssistantForm
        courseId={courseId}
        chapters={ctx.chapters}
        lessons={ctx.lessons}
        books={ctx.books}
        subject={ctx.subject}
        levels={ctx.levels}
        papers={ctx.papers.map((p) => ({ name: p.name, format: p.format }))}
        aiReady
        hasResources={hasResources}
        left={1}
        tools={tools}
        returnTo={returnTo}
        initialChapterId={chapterId}
      />
    </GeneratePanel>
  );
}

/** A section's drafts: the list beside the open draft's editor. */
export function AiDrafts({
  courseId,
  data,
  path,
  heading,
  empty,
}: {
  courseId: string;
  data: AiSectionData;
  /** This section's page; drafts open at ?draft=<id>. */
  path: string;
  heading: string;
  empty: { title: string; body: string };
}) {
  const { drafts, view, author, ctx } = data;
  if (!drafts.length && !view) return <EmptyState title={empty.title} body={empty.body} />;
  return (
    <div id="draft" className="grid scroll-mt-24 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 lg:order-1">
        {view ? (
          <DraftEditor key={view.id} courseId={courseId} draft={view} chapters={ctx.chapters} author={author} returnTo={path} />
        ) : (
          <EmptyState title="Pick a draft" body="Open one from the list to check it, edit it, and publish or export it." />
        )}
      </div>
      <aside className="lg:order-2">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{heading}</h2>
        <ul className="space-y-1.5">
          {drafts.map((d, i) => (
            <li key={d.id} className="rise-in" style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
              <Link
                href={`${path}?draft=${d.id}#draft`}
                scroll={false}
                aria-current={d.id === view?.id ? "page" : undefined}
                className={`block rounded-xl border px-3 py-2 transition-[background-color,border-color,translate] duration-[var(--dur-ui)] ease-out hover:-translate-y-px ${
                  d.id === view?.id ? "border-brand-strong/40 bg-brand/10" : "border-transparent hover:border-line hover:bg-surface"
                }`}
              >
                <span className="line-clamp-2 text-sm font-medium">{d.title}</span>
                <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                  {TOOL_INFO[d.tool].label} · {when(d.createdAt)}
                  {d.status === "published" && <span className="rounded-full bg-success/10 px-1.5 text-success">Published</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
