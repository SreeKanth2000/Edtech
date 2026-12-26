"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { and, eq, inArray, sql } from "drizzle-orm";
import { extractText, getDocumentProxy } from "unpdf";
import { getDb, t, type Db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import {
  canEditCourseResource,
  canManageCourseResources,
  canShareCourseResource,
  shareableBatchIds,
  type Actor,
} from "@/lib/permissions";
import {
  deleteObject,
  deletePrefix,
  getObjectBytes,
  headObject,
  isR2Configured,
  presignUpload,
  putObject,
  R2NotConfiguredError,
  setObjectMetadata,
} from "@/lib/r2";
import { cleanPageText } from "./chunk";
import { docxPages, ExtractError, KIND_BY_TYPE, pptxPages, txtPages } from "./extract";
import { aiSearchBinding, indexKey, resourceIndexFolder } from "./search";
import { searchResourcePages, type ResourceHit } from "./find";
import { isCategory } from "./categories";
import { resourceMetadata, type TaggedResource } from "./metadata";
import { isAdmin } from "@/lib/permissions";
import { shareTargets, type ShareTarget } from "@/lib/data/course-resources";
import { enqueue } from "@/lib/jobs/queue";

/*
 * Course resources: upload (browser → R2 with a signed URL), then processing
 * in short calls (text page by page into D1, and into ai-index/ for Cloudflare
 * AI Search), then delete. Every action checks the actor teaches the course
 * or is an admin.
 */

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MAX_BYTES = 50 * 1024 * 1024;
/** Each processing call stops after about this long; the page calls again until done. */
const TIME_BUDGET_MS = 6000;

class UserError extends Error {}

function fail(err: unknown, fallback = "Something went wrong. Please try again."): { ok: false; error: string } {
  unstable_rethrow(err);
  if (err instanceof UserError || err instanceof R2NotConfiguredError || err instanceof ExtractError) return { ok: false, error: err.message };
  console.error(err);
  return { ok: false, error: fallback };
}

async function actorFor(courseId: string): Promise<{ db: Db; actor: NonNullable<Actor> }> {
  const user = await getCurrentUser();
  if (!user) throw new UserError("Please sign in again.");
  const db = getDb();
  const actor = { id: user.id, role: user.role };
  if (!(await canManageCourseResources(db, actor, courseId))) throw new UserError("You can only manage resources for courses you teach.");
  return { db, actor };
}

async function load(db: Db, id: string) {
  const r = await db.select().from(t.courseResources).where(eq(t.courseResources.id, id)).get();
  if (!r) throw new UserError("Resource not found.");
  return r;
}

/** The resource, when this actor may change it (admins: any; teachers: their own private files). */
async function loadEditable(db: Db, actor: Actor, courseId: string, id: string) {
  const r = await load(db, id);
  if (r.courseId !== courseId) throw new UserError("Resource not found.");
  if (!(await canEditCourseResource(db, actor, r))) throw new UserError("Only an admin can change library files.");
  return r;
}

function revalidate(courseId: string) {
  revalidatePath(`/teach/courses/${courseId}/resources`);
  revalidatePath("/admin/resources/courses");
}

const safeName = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 120) || "file";

/** Asks AI Search to re-sync now (new, changed or deleted files). Its daily sync catches up if this fails. */
async function requestIndexSync() {
  const instance = aiSearchBinding();
  if (!instance?.jobs) return;
  try {
    await instance.jobs.create({ description: "Course resources changed" });
  } catch (err) {
    // 429 while a sync is cooling down (one per 30 s) is expected; the next change or the daily sync picks it up.
    console.warn("AI Search sync not started", err instanceof Error ? err.message : err);
  }
}

/** The programme, board and subject of a course's offering (empty for courses outside the catalogue). */
async function offeringTags(db: Db, courseId: string) {
  const row = await db
    .select({ programmeId: t.offerings.programmeId, boardId: t.offerings.boardId, subjectId: t.offerings.subjectId })
    .from(t.courses)
    .innerJoin(t.offerings, eq(t.offerings.id, t.courses.offeringId))
    .where(eq(t.courses.id, courseId))
    .get();
  return row ?? {};
}

// ---------- Upload ----------

export async function startCourseUpload(input: {
  courseId: string;
  chapterId: string | null;
  /** Optional: a lesson of that chapter, so students find the file right under it. */
  lessonId?: string | null;
  title: string;
  fileName: string;
  contentType: string;
  size: number;
  category?: string;
  level?: string | null;
}): Promise<Result<{ id: string; uploadUrl: string }>> {
  try {
    const { db, actor } = await actorFor(input.courseId);
    const title = input.title.trim();
    const kind = KIND_BY_TYPE[input.contentType] ?? (/\.txt$/i.test(input.fileName) ? "txt" : undefined);
    if (!title || title.length > 200) return { ok: false, error: "Enter a title (up to 200 characters)." };
    if (!kind) return { ok: false, error: "Upload a PDF, Word (.docx), PowerPoint (.pptx) or text (.txt) file." };
    if (!(input.size > 0) || input.size > MAX_BYTES) return { ok: false, error: "Files must be between 1 byte and 50 MB." };
    if (input.chapterId) {
      const ch = await db
        .select({ id: t.chapters.id })
        .from(t.chapters)
        .where(and(eq(t.chapters.id, input.chapterId), eq(t.chapters.courseId, input.courseId)))
        .get();
      if (!ch) return { ok: false, error: "That chapter isn't part of this course." };
    }
    if (input.lessonId) {
      const lesson = await db.select({ chapterId: t.lessons.chapterId, courseId: t.lessons.courseId }).from(t.lessons).where(eq(t.lessons.id, input.lessonId)).get();
      if (!lesson || lesson.courseId !== input.courseId || !input.chapterId || lesson.chapterId !== input.chapterId)
        return { ok: false, error: "Pick a lesson from the chosen chapter." };
    }
    const id = crypto.randomUUID();
    const contentType = kind === "txt" ? "text/plain" : input.contentType;
    const storageKey = `resources/${input.courseId}/${id}/${safeName(input.fileName)}`;
    const uploadUrl = await presignUpload(storageKey, contentType);
    await db.insert(t.courseResources).values({
      id,
      courseId: input.courseId,
      chapterId: input.chapterId || null,
      lessonId: input.lessonId || null,
      title,
      kind,
      category: isCategory(input.category) ? input.category : "other",
      level: input.level?.trim().toLowerCase().slice(0, 20) || null,
      // A library file is tagged with its course's programme, board and subject, so it also
      // reaches that subject's other courses; the admin can change the tags later.
      ...(actor.role === "admin" ? await offeringTags(db, input.courseId) : {}),
      fileName: input.fileName.slice(0, 255),
      contentType,
      sizeBytes: input.size,
      storageKey,
      status: "uploading",
      // An admin's upload is the course library; a teacher's is their own.
      scope: actor.role === "admin" ? "library" : "private",
      uploadedBy: actor.id,
    });
    revalidate(input.courseId);
    return { ok: true, id, uploadUrl };
  } catch (err) {
    return fail(err);
  }
}

/** Confirms the file reached the bucket and queues it for processing. */
export async function finishCourseUpload(courseId: string, id: string): Promise<Result> {
  try {
    const { db, actor } = await actorFor(courseId);
    const r = await loadEditable(db, actor, courseId, id);
    if (r.status !== "uploading") return { ok: true };
    const head = await headObject(r.storageKey);
    if (!head) {
      await db.update(t.courseResources).set({ status: "failed", error: "The file never reached storage." }).where(eq(t.courseResources.id, id));
      revalidate(courseId);
      return { ok: false, error: "The upload didn't reach storage. Check the R2 bucket's CORS settings allow this site, then try again." };
    }
    if (head.size > MAX_BYTES) {
      await deleteObject(r.storageKey);
      await db.update(t.courseResources).set({ status: "failed", error: "File is larger than 50 MB." }).where(eq(t.courseResources.id, id));
      revalidate(courseId);
      return { ok: false, error: "That file is larger than 50 MB." };
    }
    await db.update(t.courseResources).set({ status: "pending", sizeBytes: head.size, error: null }).where(eq(t.courseResources.id, id));
    // The browser's signed upload can't carry metadata; add the ids and tags now.
    await setObjectMetadata(r.storageKey, r.contentType, resourceMetadata(r)).catch((err) => console.warn("Couldn't tag the upload", err));
    revalidate(courseId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Processing ----------

/** Saves pages (skipping empty ones) to D1 and, when R2 is set up, to the AI Search folder. */
async function savePages(db: Db, r: TaggedResource & { title: string }, pages: { page: number; text: string }[]) {
  const rows = pages.filter((p) => p.text.trim());
  // D1 caps bound parameters per statement, so insert in small slices.
  for (let i = 0; i < rows.length; i += 20) {
    await db
      .insert(t.courseResourcePages)
      .values(rows.slice(i, i + 20).map((p) => ({ resourceId: r.id, courseId: r.courseId, page: p.page, text: p.text })))
      .onConflictDoUpdate({ target: [t.courseResourcePages.resourceId, t.courseResourcePages.page], set: { text: sql`excluded.text` } });
  }
  if (!isR2Configured()) return;
  for (const p of rows) {
    await putObject(indexKey(r.courseId, r.id, p.page), `${r.title}\n\n${p.text}`, "text/plain; charset=utf-8", resourceMetadata(r, p.page));
  }
}

/**
 * Called repeatedly by the upload form: reads the next pages of the file into
 * text and reports progress. Resumes from pages_done after an interruption.
 */
export async function processCourseResource(courseId: string, id: string): Promise<Result<{ done: boolean; pagesDone: number; pagesTotal: number | null }>> {
  const started = Date.now();
  let db: Db | null = null;
  try {
    const a = await actorFor(courseId);
    db = a.db;
    const r = await loadEditable(db, a.actor, courseId, id);
    if (r.status === "ready" || r.status === "no_text") return { ok: true, done: true, pagesDone: r.pagesDone, pagesTotal: r.pagesTotal };
    if (r.status === "uploading") return { ok: false, error: "This file hasn't finished uploading." };
    if (r.status === "failed") return { ok: false, error: r.error ?? "Processing failed. Use Re-process to try again." };
    if (r.status === "pending") await db.update(t.courseResources).set({ status: "processing", error: null }).where(eq(t.courseResources.id, id));

    const bytes = await getObjectBytes(r.storageKey);
    let pagesDone = r.pagesDone;
    let total: number;

    if (r.kind === "pdf") {
      let pdf;
      try {
        pdf = await getDocumentProxy(bytes);
      } catch {
        throw new ExtractError("Couldn't open this PDF. It may be damaged or password-protected.");
      }
      total = pdf.numPages;
      // Always at least one page per call, so a slow download can't stall progress.
      while (pagesDone < total && (pagesDone === r.pagesDone || Date.now() - started < TIME_BUDGET_MS)) {
        const batch: { page: number; text: string }[] = [];
        for (let n = pagesDone + 1; n <= Math.min(pagesDone + 5, total); n++) {
          const { text } = await extractText(pdf, { pages: [n] });
          batch.push({ page: n, text: cleanPageText(text[0] ?? "") });
        }
        await savePages(db, r, batch);
        pagesDone += batch.length;
        await db.update(t.courseResources).set({ pagesTotal: total, pagesDone }).where(eq(t.courseResources.id, id));
      }
      await pdf.cleanup().catch(() => {});
    } else {
      const texts = r.kind === "docx" ? docxPages(bytes) : r.kind === "pptx" ? pptxPages(bytes) : txtPages(bytes);
      total = texts.length;
      await savePages(db, r, texts.map((text, i) => ({ page: i + 1, text })));
      pagesDone = total;
    }

    if (pagesDone < total) {
      revalidate(courseId);
      return { ok: true, done: false, pagesDone, pagesTotal: total };
    }
    const withText = await db
      .select({ page: t.courseResourcePages.page })
      .from(t.courseResourcePages)
      .where(eq(t.courseResourcePages.resourceId, id))
      .limit(1)
      .get();
    await db
      .update(t.courseResources)
      .set({
        status: withText ? "ready" : "no_text",
        pagesTotal: total,
        pagesDone: total,
        error: withText ? null : "No text found. Scanned pages need OCR, which isn't set up.",
        indexedAt: withText && isR2Configured() ? new Date() : null,
      })
      .where(eq(t.courseResources.id, id));
    if (withText) await requestIndexSync();
    revalidate(courseId);
    return { ok: true, done: true, pagesDone: total, pagesTotal: total };
  } catch (err) {
    const res = fail(err, "Processing failed. Use Re-process to try again.");
    if (db && !(err instanceof R2NotConfiguredError) && !(err instanceof UserError)) {
      await db.update(t.courseResources).set({ status: "failed", error: res.error }).where(eq(t.courseResources.id, id)).catch(() => {});
      revalidate(courseId);
    }
    return res;
  }
}

/** Clears the extracted text and starts again from the first page. */
export async function reprocessCourseResource(courseId: string, id: string): Promise<Result> {
  try {
    const { db, actor } = await actorFor(courseId);
    const r = await loadEditable(db, actor, courseId, id);
    if (r.status === "uploading") return { ok: false, error: "This file hasn't finished uploading." };
    await db.delete(t.courseResourcePages).where(eq(t.courseResourcePages.resourceId, id));
    if (isR2Configured()) await deletePrefix(resourceIndexFolder(courseId, id));
    await db
      .update(t.courseResources)
      .set({ status: "pending", pagesDone: 0, pagesTotal: null, error: null, indexedAt: null })
      .where(eq(t.courseResources.id, id));
    revalidate(courseId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/** Removes the file, its page text and its AI Search pages, then asks the index to re-sync. */
export async function deleteCourseResource(courseId: string, id: string): Promise<Result> {
  try {
    const { db, actor } = await actorFor(courseId);
    const r = await loadEditable(db, actor, courseId, id);
    if (isR2Configured()) {
      await deleteObject(r.storageKey);
      await deletePrefix(resourceIndexFolder(courseId, id));
    }
    await db.delete(t.courseResources).where(eq(t.courseResources.id, id));
    await requestIndexSync();
    revalidate(courseId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Search ----------

/** Keyword search: a teacher searches their own uploads to a course; admins one course's files or every course. */
export async function searchCourseResources(courseId: string | null, query: string): Promise<Result<{ hits: ResourceHit[] }>> {
  try {
    const q = query.trim().slice(0, 200);
    if (q.length < 2) return { ok: true, hits: [] };
    if (courseId) {
      const { db, actor } = await actorFor(courseId);
      return { ok: true, hits: await searchResourcePages(db, courseId, q, { id: actor.id, admin: actor.role === "admin" }) };
    }
    const user = await getCurrentUser();
    if (!user || !isAdmin({ id: user.id, role: user.role })) throw new UserError("Only admins can search every course.");
    return { ok: true, hits: await searchResourcePages(getDb(), null, q, { id: user.id, admin: true }) };
  } catch (err) {
    return fail(err, "Search failed. Please try again.");
  }
}

// ---------- Sharing with students ----------

/** Loads a resource this actor may share, and the batches they may share it with. */
async function shareContext(courseId: string, id: string) {
  const { db, actor } = await actorFor(courseId);
  // The file may come from another course's library, when its tags match this course.
  if (!(await canShareCourseResource(db, actor, id, courseId))) throw new UserError("Resource not found.");
  const allowed = await shareableBatchIds(db, actor, courseId);
  return { db, actor, allowed };
}

function revalidateShare(courseId: string) {
  revalidate(courseId);
  revalidatePath("/learn/courses", "layout");
}

/** Shares or unshares in one course: only the actor's batches change; a batch already shared keeps its on/off state. */
async function applyBatches(courseId: string, id: string, batchIds: string[]) {
  const { db, actor, allowed } = await shareContext(courseId, id);
  const want = [...new Set(batchIds)];
  if (want.some((b) => !allowed.includes(b))) throw new UserError("You can share only with your own batches.");
  const S = t.courseResourceShares;
  const remove = allowed.filter((b) => !want.includes(b));
  if (remove.length) await db.delete(S).where(and(eq(S.resourceId, id), inArray(S.batchId, remove)));
  if (want.length) {
    await db
      .insert(S)
      .values(want.map((batchId) => ({ resourceId: id, batchId, enabled: true, sharedBy: actor.id })))
      .onConflictDoNothing();
  }
  revalidateShare(courseId);
}

/** Sets which of the actor's batches in one course see this resource. */
export async function setResourceBatches(courseId: string, id: string, batchIds: string[]): Promise<Result> {
  try {
    await applyBatches(courseId, id, batchIds);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/**
 * The courses (and the actor's batches in each) this resource can be shared
 * with, the course being worked in first. Used by the Share panel.
 */
export async function loadShareTargets(courseId: string, id: string): Promise<{ ok: true; targets: ShareTarget[] } | { ok: false; error: string }> {
  try {
    const { db, actor } = await shareContext(courseId, id);
    return { ok: true, targets: await shareTargets(db, actor, id, courseId) };
  } catch (err) {
    return fail(err);
  }
}

/** Saves the Share panel: for each course listed, exactly these of the actor's batches see the resource. */
export async function saveResourceShares(id: string, picks: { courseId: string; batchIds: string[] }[]): Promise<Result> {
  try {
    for (const p of picks) await applyBatches(p.courseId, id, p.batchIds);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Switches the resource on or off for students in every batch the actor
 * shared it with (any course), without unsharing it.
 */
export async function setResourceSharingEnabled(courseId: string, id: string, enabled: boolean): Promise<Result> {
  try {
    const { db, actor } = await shareContext(courseId, id);
    const S = t.courseResourceShares;
    const B = t.batches;
    const mine = (
      await db
        .select({ batchId: S.batchId })
        .from(S)
        .innerJoin(B, eq(B.id, S.batchId))
        .where(and(eq(S.resourceId, id), isAdmin(actor) ? undefined : eq(B.teacherId, actor.id)))
    ).map((r) => r.batchId);
    if (!mine.length) return { ok: false, error: "It isn't shared with any of your batches yet." };
    await db
      .update(S)
      .set({ enabled })
      .where(and(eq(S.resourceId, id), inArray(S.batchId, mine)));
    revalidateShare(courseId);
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}

// ---------- Library tags (admins) ----------

export type LibraryTags = {
  programmeId: string | null;
  boardId: string | null;
  subjectId: string | null;
  level: string | null;
  unit: string | null;
  /** Optional: type, textbook, chapter and lesson (the chapter and lesson must belong to the file's course). */
  category?: string;
  bookTitle?: string | null;
  chapterId?: string | null;
  lessonId?: string | null;
};

/**
 * Sets a library file's tags. With a subject, the file reaches every course
 * of that subject (narrowed by programme, board and level), so those courses'
 * teachers and AI assistants get it; without one, only its own course does.
 * Admins only. The R2 metadata follows in a background job.
 */
export async function updateLibraryTags(id: string, tags: LibraryTags): Promise<Result> {
  try {
    const user = await getCurrentUser();
    if (!user || !isAdmin({ id: user.id, role: user.role })) throw new UserError("Only admins can tag library files.");
    const db = getDb();
    const r = await load(db, id);
    if (r.scope !== "library") return { ok: false, error: "Only library files have tags. This is a teacher's own file." };
    const clean = (v: string | null, max: number) => (v ?? "").trim().slice(0, max) || null;
    const next = {
      programmeId: clean(tags.programmeId, 40),
      boardId: clean(tags.boardId, 40),
      subjectId: clean(tags.subjectId, 40),
      level: clean(tags.level, 20)?.toLowerCase() ?? null,
      unit: clean(tags.unit, 120),
    };
    const [p, b, s] = await Promise.all([
      next.programmeId ? db.select({ id: t.programmes.id }).from(t.programmes).where(eq(t.programmes.id, next.programmeId)).get() : true,
      next.boardId ? db.select({ id: t.boards.id }).from(t.boards).where(eq(t.boards.id, next.boardId)).get() : true,
      next.subjectId ? db.select({ id: t.subjects.id }).from(t.subjects).where(eq(t.subjects.id, next.subjectId)).get() : true,
    ]);
    if (!p || !b || !s) return { ok: false, error: "Pick the programme, board and subject from the lists." };
    if (!next.subjectId && (next.programmeId || next.boardId || next.level)) {
      return { ok: false, error: "Choose a subject first: programme, board and level only narrow a subject." };
    }
    const more: Partial<typeof t.courseResources.$inferInsert> = {};
    if (tags.category !== undefined) {
      if (!isCategory(tags.category)) return { ok: false, error: "Choose a type from the list." };
      more.category = tags.category;
    }
    if (tags.bookTitle !== undefined) more.bookTitle = clean(tags.bookTitle, 200);
    if (tags.chapterId !== undefined) {
      const chapterId = clean(tags.chapterId, 60);
      if (chapterId) {
        const ch = await db.select({ id: t.chapters.id }).from(t.chapters).where(and(eq(t.chapters.id, chapterId), eq(t.chapters.courseId, r.courseId))).get();
        if (!ch) return { ok: false, error: "That chapter isn't part of this file's course." };
      }
      more.chapterId = chapterId;
      more.lessonId = null;
    }
    if (tags.lessonId) {
      const lesson = await db.select({ chapterId: t.lessons.chapterId, courseId: t.lessons.courseId }).from(t.lessons).where(eq(t.lessons.id, tags.lessonId)).get();
      const chapterId = more.chapterId !== undefined ? more.chapterId : r.chapterId;
      if (!lesson || lesson.courseId !== r.courseId || lesson.chapterId !== chapterId) return { ok: false, error: "Pick a lesson from the chosen chapter." };
      more.lessonId = tags.lessonId;
    }
    await db.update(t.courseResources).set({ ...next, ...more }).where(eq(t.courseResources.id, id));
    if (isR2Configured()) await enqueue({ type: "resource.retag", resourceId: id, fromPage: 0 });
    revalidatePath("/admin/resources/courses");
    revalidatePath("/teach/courses", "layout");
    return { ok: true };
  } catch (err) {
    return fail(err);
  }
}
