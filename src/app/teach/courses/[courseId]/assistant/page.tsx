import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { and, count, desc, eq, or } from "drizzle-orm";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui";
import { getDb, t } from "@/db";
import type { DraftContent } from "@/lib/ai-course";
import { isAiConfigured } from "@/lib/ai";
import { aiAllowance } from "@/lib/ai-usage";
import { requireRole } from "@/lib/auth";
import { canUseAiAssistant } from "@/lib/permissions";
import { AssistantForm } from "./assistant-form";
import { courseAiContext } from "./context";
import { DraftEditor, type DraftView } from "./draft-editor";
import { TOOL_INFO } from "./tools";

export const metadata: Metadata = { title: "AI assistant" };

const when = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export default async function AssistantPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ draft?: string }>;
}) {
  const [{ courseId }, { draft: draftId }] = await Promise.all([params, searchParams]);
  const user = await requireRole("teacher");
  const db = getDb();
  if (!(await canUseAiAssistant(db, { id: user.id, role: user.role }, courseId))) notFound();

  const D = t.aiDrafts;
  const [ctx, [ready], allowance, drafts] = await Promise.all([
    courseAiContext(db, courseId),
    db
      .select({ n: count() })
      .from(t.courseResources)
      .where(
        and(
          eq(t.courseResources.courseId, courseId),
          eq(t.courseResources.status, "ready"),
          // The course library plus this teacher's own files: what the assistant can use.
          or(eq(t.courseResources.scope, "library"), eq(t.courseResources.uploadedBy, user.id)),
        ),
      ),
    aiAllowance(db, user.id),
    db
      .select({ id: D.id, tool: D.tool, title: D.title, status: D.status, createdAt: D.createdAt, author: t.profiles.fullName })
      .from(D)
      .leftJoin(t.profiles, eq(t.profiles.id, D.createdBy))
      .where(eq(D.courseId, courseId))
      .orderBy(desc(D.createdAt))
      .limit(60),
  ]);
  const hasResources = (ready?.n ?? 0) > 0;

  // The open draft: only from this course.
  const open = draftId ? await db.select().from(D).where(and(eq(D.id, draftId), eq(D.courseId, courseId))).get() : undefined;
  const openAuthor = open ? drafts.find((d) => d.id === open.id)?.author || null : null;
  const view: DraftView | null = open
    ? {
        id: open.id,
        tool: open.tool,
        title: open.title,
        status: open.status,
        content: open.content as DraftContent,
        sources: open.sources,
        assessmentId: open.assessmentId,
        chapterId: open.chapterId,
        createdBy: open.createdBy,
        createdAt: open.createdAt.toISOString(),
      }
    : null;
  const base = `/teach/courses/${courseId}`;

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={base} className="hover:text-ink">← {ctx.courseTitle}</Link>
      </nav>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="AI assistant" description="Works only from this course's resources, and shows where every answer came from." />
        <p className="mt-2 rounded-full bg-line/60 px-3 py-1 text-xs font-semibold text-muted" title="Requests in the last 24 hours">
          {allowance.left} of {allowance.limit} requests left today
        </p>
      </div>

      {!isAiConfigured() && (
        <p className="mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">AI generation isn&apos;t set up yet (no Claude API key on the server).</p>
      )}
      {!hasResources && (
        <p className="mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          The assistant needs material to work from.{" "}
          <Link href={`${base}/resources`} className="font-semibold underline">
            Upload a textbook, notes or slides
          </Link>{" "}
          first.
        </p>
      )}

      <Card className="mb-8">
        <AssistantForm
          courseId={courseId}
          chapters={ctx.chapters}
          levels={ctx.levels}
          papers={ctx.papers.map((p) => ({ name: p.name, format: p.format }))}
          aiReady={isAiConfigured()}
          hasResources={hasResources}
          left={allowance.left}
        />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 lg:order-1">
          {view ? (
            <DraftEditor key={view.id} courseId={courseId} draft={view} chapters={ctx.chapters} author={openAuthor} />
          ) : drafts.length ? (
            <EmptyState title="Pick a draft" body="Open one from the list to check it, edit it, and publish or export it." />
          ) : (
            <EmptyState title="No drafts yet" body="Ask a question or create a quiz, slides or notes above. Results are saved here as drafts." />
          )}
        </div>
        <aside className={`lg:order-2 ${drafts.length ? "" : "hidden"}`}>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Drafts</h2>
          <ul className="space-y-1.5">
            {drafts.map((d, i) => (
              <li key={d.id} className="rise-in" style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
                <Link
                  href={`${base}/assistant?draft=${d.id}#draft`}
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
    </>
  );
}
