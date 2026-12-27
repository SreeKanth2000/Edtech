import "server-only";
import { and, asc, eq, inArray, max, sql } from "drizzle-orm";
import { z } from "zod";
import { t, type Db } from "@/db";
import { aiErrorFrom, aiModel, generate, isAiConfigured, type AiUsage } from "@/lib/ai";
import { checkAiGate } from "@/lib/ai-budget";
import { maxCallCostUsd } from "@/lib/ai-pricing";
import { logAiUsage } from "@/lib/ai-usage";
import { visibleInCourse } from "@/lib/resources/visibility";
import { editionYear, parseContents, sameTitle, type Outline } from "./parse";

/*
 * Fills a course's chapters and lessons from its latest textbook edition. It runs once per course
 * when an admin asks (Admin → Courses → course → Chapters and lessons), never on its own. Existing
 * chapters and lessons are kept: only missing ones are added, matched by title.
 */

/** How many of the book's first pages are read to find the contents. */
const CONTENTS_PAGES = 30;

/** The latest textbook edition visible to this course, by the year in its title (then newest upload). */
export async function latestTextbook(db: Db, courseId: string) {
  const R = t.courseResources;
  const rows = await db
    .select({ id: R.id, title: R.title, bookTitle: R.bookTitle, createdAt: R.createdAt })
    .from(R)
    .where(and(eq(R.category, "textbook"), eq(R.status, "ready"), sql`${R.scope} <> 'private'`, visibleInCourse("course_resources", courseId, null)));
  const ranked = rows
    .map((r) => ({ ...r, year: editionYear(`${r.bookTitle ?? ""} ${r.title}`) }))
    .sort((a, b) => b.year - a.year || b.createdAt.getTime() - a.createdAt.getTime());
  return ranked[0] ?? null;
}

async function contentsText(db: Db, resourceId: string) {
  const P = t.courseResourcePages;
  const pages = await db
    .select({ text: P.text })
    .from(P)
    .where(and(eq(P.resourceId, resourceId), sql`${P.page} <= ${CONTENTS_PAGES}`))
    .orderBy(asc(P.page));
  return pages.map((p) => p.text).join("\n");
}

const OutlineSchema = z.object({
  chapters: z
    .array(z.object({ title: z.string().min(2).max(160), lessons: z.array(z.string().min(2).max(160)).max(40) }))
    .max(40),
});

export type OutlinePreview =
  | { ok: true; book: { id: string; title: string }; method: "contents" | "ai"; outline: Outline }
  | { ok: false; error: string };

/**
 * Reads the outline of the course's latest textbook: the rules first; the AI only when `useAi` is
 * set and the rules can't read the contents page (it costs a little, within the AI budget).
 */
export async function previewOutline(db: Db, courseId: string, adminId: string, useAi: boolean): Promise<OutlinePreview> {
  const book = await latestTextbook(db, courseId);
  if (!book) return { ok: false, error: "This course has no textbook in the Library yet. Upload one and tag it with this course." };
  const text = await contentsText(db, book.id);
  if (!text.trim()) return { ok: false, error: `No text could be read from "${book.title}" (it may be a scanned copy).` };
  const label = { id: book.id, title: book.bookTitle ?? book.title };
  const ruled = parseContents(text);
  if (ruled) return { ok: true, book: label, method: "contents", outline: ruled };
  if (!useAi) return { ok: false, error: `The contents page of "${label.title}" couldn't be read with the rules. Try "Read with AI".` };
  if (!isAiConfigured()) return { ok: false, error: "AI isn't set up, so the contents can't be read with AI." };

  const model = aiModel();
  const maxTokens = 2500;
  const gate = await checkAiGate(db, adminId, new Date(), maxCallCostUsd(model, maxTokens, 8000));
  if (!gate.ok) return { ok: false, error: `AI is paused: ${gate.short}` };
  let usage: AiUsage | null = null;
  try {
    const out = await generate({
      system:
        "You read the first pages of a textbook and return its table of contents: the chapters (or units) in order, each with its lessons (numbered sections) in order. Use the book's own titles, without numbers or page numbers. Fix words broken by text extraction (\"nance\" is \"finance\", \"Cash ow\" is \"Cash flow\"). Never add chapters or lessons that aren't in the contents. If there is no contents page, return an empty list.",
      prompt: `Book: ${label.title}\n\n${text.slice(0, 24_000)}`,
      schema: OutlineSchema,
      maxTokens,
      model,
      onUsage: (u) => (usage = u),
    });
    const chapters = out.chapters.map((c) => ({ title: c.title.trim(), lessons: c.lessons.map((l) => l.trim()).filter(Boolean) })).filter((c) => c.title);
    if (!chapters.length) return { ok: false, error: `The AI couldn't find a contents page in "${label.title}".` };
    return { ok: true, book: label, method: "ai", outline: { chapters } };
  } catch (err) {
    const e = aiErrorFrom(err);
    return { ok: false, error: e instanceof Error ? e.message : "The AI couldn't read the contents." };
  } finally {
    const u = usage as AiUsage | null;
    if (u) await logAiUsage(db, { teacherId: adminId, courseId, tool: "outline", model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, cacheReadTokens: u.cacheReadTokens, cacheWriteTokens: u.cacheWriteTokens, cached: u.cached, ok: true });
  }
}

/** Adds the outline's missing chapters and lessons to the course (nothing is removed or renamed). */
export async function saveOutline(
  db: Db,
  courseId: string,
  outline: Outline,
  run: { resourceId: string | null; bookTitle: string; method: "contents" | "ai"; ranBy: string },
) {
  const C = t.chapters;
  const L = t.lessons;
  const existing = await db.select({ id: C.id, title: C.title, position: C.position }).from(C).where(eq(C.courseId, courseId));
  const lessonRows = existing.length
    ? await db.select({ chapterId: L.chapterId, title: L.title, position: L.position }).from(L).where(inArray(L.chapterId, existing.map((c) => c.id)))
    : [];
  let nextChapter = ((await db.select({ n: max(C.position) }).from(C).where(eq(C.courseId, courseId)).get())?.n ?? -1) + 1;
  let chaptersAdded = 0;
  let lessonsAdded = 0;
  const writes = [];
  for (const ch of outline.chapters.slice(0, 40)) {
    const title = ch.title.trim().slice(0, 200);
    if (!title) continue;
    let chapter = existing.find((c) => sameTitle(c.title, title));
    if (!chapter) {
      chapter = { id: crypto.randomUUID(), title, position: nextChapter++ };
      existing.push(chapter);
      writes.push(db.insert(C).values({ id: chapter.id, courseId, title, position: chapter.position }));
      chaptersAdded++;
    }
    const mine = lessonRows.filter((l) => l.chapterId === chapter!.id);
    let next = mine.reduce((m, l) => Math.max(m, l.position), -1) + 1;
    for (const raw of ch.lessons.slice(0, 40)) {
      const lt = raw.trim().slice(0, 200);
      if (!lt || mine.some((l) => sameTitle(l.title, lt))) continue;
      const row = { chapterId: chapter.id, title: lt, position: next++ };
      mine.push(row);
      lessonRows.push(row);
      writes.push(db.insert(L).values({ chapterId: chapter.id, courseId, title: lt, kind: "notes", position: row.position }));
      lessonsAdded++;
    }
  }
  writes.push(db.insert(t.outlineImports).values({ courseId, resourceId: run.resourceId, bookTitle: run.bookTitle.slice(0, 300), method: run.method, chaptersAdded, lessonsAdded, ranBy: run.ranBy }));
  // D1 batches are atomic; chunked to stay well inside its statement limits.
  for (let i = 0; i < writes.length; i += 80) {
    const chunk = writes.slice(i, i + 80);
    await db.batch(chunk as unknown as Parameters<Db["batch"]>[0]);
  }
  return { chaptersAdded, lessonsAdded };
}

/** The last time this course's outline was filled from a textbook, if ever. */
export async function lastOutlineImport(db: Db, courseId: string) {
  return db
    .select()
    .from(t.outlineImports)
    .where(eq(t.outlineImports.courseId, courseId))
    .orderBy(sql`${t.outlineImports.createdAt} desc`)
    .limit(1)
    .get();
}
