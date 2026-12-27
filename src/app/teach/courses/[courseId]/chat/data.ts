import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { t, type Db } from "@/db";
import type { DraftContent } from "@/lib/ai-course";
import type { ChatTool } from "@/lib/chat/intent";
import { sourcesForViewer } from "@/lib/resources/source-view";

/*
 * The course chat's history, as the page and the chat actions show it: each
 * message with the result card it made (the AI draft), newest last.
 */

export type ChatDraftView = {
  id: string;
  tool: ChatTool;
  title: string;
  status: "chat" | "draft" | "approved" | "published";
  content: DraftContent;
  sources: ReturnType<typeof sourcesForViewer>;
  assessmentId: string | null;
  batchId: string | null;
  /** The batches it's shared with (published notes, flashcards, quizzes and tests). */
  batchIds: string[];
  chapterId: string | null;
  createdAt: string;
};

export type ChatMessageView = {
  id: string;
  role: "teacher" | "assistant";
  kind: "text" | "follow_up" | "draft" | "notice" | "error";
  text: string;
  createdAt: string;
  /** Where the request pointed on the course map, and how it reads. */
  scope: { chapterId: string | null; lessonId: string | null; label: string } | null;
  /** The request it answered, when it can be made again (Regenerate). */
  canRegenerate: boolean;
  draft: ChatDraftView | null;
};

type Row = typeof t.courseChatMessages.$inferSelect;

export async function chatViews(db: Db, rows: Row[]): Promise<ChatMessageView[]> {
  const ids = rows.map((r) => r.draftId).filter((x): x is string => Boolean(x));
  const drafts = ids.length ? await db.select().from(t.aiDrafts).where(inArray(t.aiDrafts.id, ids)) : [];
  const byId = new Map(drafts.map((d) => [d.id, d]));
  const shares = ids.length ? await db.select().from(t.aiDraftBatches).where(inArray(t.aiDraftBatches.draftId, ids)) : [];
  const sharedWith = (d: { id: string; batchId: string | null }) => {
    const own = shares.filter((x) => x.draftId === d.id).map((x) => x.batchId);
    return own.length ? own : d.batchId ? [d.batchId] : [];
  };
  return rows.map((r) => {
    const d = r.draftId ? byId.get(r.draftId) : undefined;
    const data = r.data as { intent?: { chapterId?: string | null; lessonId?: string | null }; scopeLabel?: string };
    return {
      id: r.id,
      role: r.role,
      kind: r.kind,
      text: r.text,
      createdAt: r.createdAt.toISOString(),
      scope: data.intent ? { chapterId: data.intent.chapterId ?? null, lessonId: data.intent.lessonId ?? null, label: data.scopeLabel ?? "" } : null,
      canRegenerate: r.role === "assistant" && Boolean(data.intent) && r.kind !== "follow_up",
      draft: d
        ? {
            id: d.id,
            tool: d.tool,
            title: d.title,
            status: d.status,
            content: d.content as DraftContent,
            // Teachers see each source's title, chapter and page; the AI's Library files are never linked.
            sources: sourcesForViewer(d.sources),
            assessmentId: d.assessmentId,
            batchId: d.batchId,
            batchIds: sharedWith(d),
            chapterId: d.chapterId,
            createdAt: d.createdAt.toISOString(),
          }
        : null,
    };
  });
}

/** The last `limit` messages of this teacher's chat on this course, oldest first. */
export async function loadChat(db: Db, courseId: string, teacherId: string, limit = 60): Promise<ChatMessageView[]> {
  const M = t.courseChatMessages;
  const rows = await db
    .select()
    .from(M)
    .where(and(eq(M.courseId, courseId), eq(M.teacherId, teacherId)))
    .orderBy(desc(M.createdAt))
    .limit(limit);
  return chatViews(db, rows.reverse());
}

/** The teacher's own batches of this course (what "Share with batch" offers). */
export async function shareTargets(db: Db, courseId: string, teacherId: string) {
  return db
    .select({ id: t.batches.id, name: t.batches.name })
    .from(t.batches)
    .where(and(eq(t.batches.courseId, courseId), eq(t.batches.teacherId, teacherId)))
    .orderBy(asc(t.batches.name));
}

/** What the teacher made recently, newest first (for the suggestion chips). */
export async function recentTools(db: Db, courseId: string, teacherId: string): Promise<ChatTool[]> {
  const rows = await db
    .select({ tool: t.aiDrafts.tool })
    .from(t.aiDrafts)
    .where(and(eq(t.aiDrafts.courseId, courseId), eq(t.aiDrafts.createdBy, teacherId)))
    .orderBy(desc(t.aiDrafts.createdAt))
    .limit(6);
  return rows.map((r) => r.tool);
}
