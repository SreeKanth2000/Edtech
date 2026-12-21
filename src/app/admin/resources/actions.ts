"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { extractText, getDocumentProxy } from "unpdf";
import { requireRole } from "@/lib/auth";
import { deleteObject, getObjectBytes, headObject, presignUpload, R2NotConfiguredError } from "@/lib/r2";
import { chunkPage, cleanPageText } from "@/lib/resources/chunk";
import { count, eq } from "drizzle-orm";
import { getDb, t, type Db } from "@/db";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const PATH = "/admin/resources";

/** Largest file accepted, in bytes. */
const MAX_BYTES = 100 * 1024 * 1024;

const TYPES: Record<string, "pdf" | "image"> = {
  "application/pdf": "pdf",
  "image/png": "image",
  "image/jpeg": "image",
  "image/webp": "image",
};

/**
 * Each processing call stops after this long and reports progress; the admin
 * page calls again until the file is done. Keeps every request well inside
 * the host's function time limit, even for long textbooks.
 */
const TIME_BUDGET_MS = 7000;

class UserError extends Error {}

/** Every action starts here: only admins get past it (others are redirected). */
async function admin() {
  const user = await requireRole("admin");
  const db = await getDb();
  return { user, db };
}

function message(err: unknown, fallback = "Something went wrong. Please try again.") {
  unstable_rethrow(err);
  if (err instanceof UserError || err instanceof R2NotConfiguredError) return err.message;
  console.error(err);
  return fallback;
}

const safeName = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 120) || "file";

async function loadResource(db: Db, id: string) {
  const row = await db
    .select({
      id: t.resources.id,
      kind: t.resources.kind,
      storageKey: t.resources.storageKey,
      status: t.resources.status,
      pagesTotal: t.resources.pagesTotal,
      pagesDone: t.resources.pagesDone,
    })
    .from(t.resources)
    .where(eq(t.resources.id, id))
    .get();
  if (!row) throw new UserError("Resource not found.");
  return row;
}

type ResourceFields = Partial<Omit<typeof t.resources.$inferInsert, "id">>;

async function update(db: Db, id: string, fields: ResourceFields) {
  await db.update(t.resources).set({ ...fields, updatedAt: new Date() }).where(eq(t.resources.id, id));
}

// ---------- Upload ----------

/**
 * Step 1: records the resource and returns a short-lived signed URL the
 * browser uses to PUT this one file into the private bucket.
 */
export async function startUpload(input: {
  title: string;
  subject: string;
  grade: string;
  fileName: string;
  contentType: string;
  size: number;
}): Promise<Result<{ id: string; uploadUrl: string }>> {
  try {
    const { user, db } = await admin();
    const title = input.title.trim();
    const subject = input.subject.trim();
    const grade = input.grade.trim();
    const kind = TYPES[input.contentType];
    if (!title || title.length > 200) return { ok: false, error: "Enter a title (up to 200 characters)." };
    if (!subject || subject.length > 100) return { ok: false, error: "Enter a subject." };
    if (!grade || grade.length > 100) return { ok: false, error: "Enter a grade or level." };
    if (!kind) return { ok: false, error: "Upload a PDF or an image (PNG, JPEG or WebP)." };
    if (!(input.size > 0) || input.size > MAX_BYTES) return { ok: false, error: "Files must be between 1 byte and 100 MB." };

    const id = crypto.randomUUID();
    const storageKey = `library/${id}/${safeName(input.fileName)}`;
    const uploadUrl = await presignUpload(storageKey, input.contentType);

    await db.insert(t.resources).values({
      id,
      title,
      subject,
      grade,
      kind,
      fileName: input.fileName.slice(0, 255),
      contentType: input.contentType,
      sizeBytes: input.size,
      storageKey,
      status: "uploading",
      uploadedBy: user.id,
    });
    revalidatePath(PATH);
    return { ok: true, id, uploadUrl };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Step 2: confirms the file reached the bucket, then queues it for processing. */
export async function finishUpload(id: string): Promise<Result> {
  try {
    const { db } = await admin();
    const r = await loadResource(db, id);
    if (r.status !== "uploading") return { ok: true };
    const head = await headObject(r.storageKey);
    if (!head) {
      await update(db!, id, { status: "failed", error: "The file never reached storage. Delete this entry and upload again." });
      revalidatePath(PATH);
      return { ok: false, error: "The upload didn't reach storage. Check the R2 bucket's CORS settings allow this site, then try again." };
    }
    if (head.size > MAX_BYTES) {
      await deleteObject(r.storageKey);
      await update(db!, id, { status: "failed", error: "File is larger than 100 MB." });
      revalidatePath(PATH);
      return { ok: false, error: "That file is larger than 100 MB." };
    }
    await update(db!, id, { status: "pending", sizeBytes: head.size, error: null });
    revalidatePath(PATH);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

// ---------- Processing ----------

/**
 * Step 3, called repeatedly: extracts text from the next pages of a PDF,
 * splits each page into chunks and saves them with their page numbers, then
 * reports progress. Resumes from `pages_done`, so it can continue after an
 * interruption. Images are stored only: reading text from them needs OCR.
 */
export async function processResource(id: string): Promise<Result<{ done: boolean; pagesDone: number; pagesTotal: number | null }>> {
  const started = Date.now();
  let db: Db | null = null;
  try {
    const ctx = await admin();
    db = ctx.db;
    const r = await loadResource(db, id);

    if (r.status === "ready" || r.status === "no_text") return { ok: true, done: true, pagesDone: r.pagesDone, pagesTotal: r.pagesTotal };
    if (r.status === "uploading") return { ok: false, error: "This file hasn't finished uploading." };
    if (r.status === "failed") return { ok: false, error: "Processing failed. Use Re-process to try again." };

    if (r.kind === "image") {
      await update(db!, id, {
        status: "no_text",
        error: "Stored. Text isn't extracted from images yet (that needs OCR).",
        processedAt: new Date(),
      });
      revalidatePath(PATH);
      return { ok: true, done: true, pagesDone: 0, pagesTotal: null };
    }

    if (r.status === "pending") await update(db!, id, { status: "processing", error: null });

    const bytes = await getObjectBytes(r.storageKey);
    let pdf;
    try {
      pdf = await getDocumentProxy(bytes);
    } catch (err) {
      console.error(err);
      throw new UserError("Couldn't open this PDF. It may be damaged or password-protected.");
    }
    const total = pdf.numPages;
    if (r.pagesTotal !== total) await update(db!, id, { pagesTotal: total });

    let page = r.pagesDone;
    let rows: (typeof t.resourceChunks.$inferInsert)[] = [];
    const flush = async () => {
      // D1 caps bound parameters per statement, so insert in small slices.
      for (let i = 0; i < rows.length; i += 15) {
        await db!.insert(t.resourceChunks).values(rows.slice(i, i + 15)).onConflictDoNothing();
      }
      rows = [];
      await update(db!, id, { pagesDone: page });
    };

    // Always do at least one page per call, so a slow download can't stall progress.
    while (page < total && (page === r.pagesDone || Date.now() - started < TIME_BUDGET_MS)) {
      const n = page + 1;
      const { text } = await extractText(pdf, { pages: [n] });
      chunkPage(cleanPageText(text[0] ?? "")).forEach((content, i) =>
        rows.push({ resourceId: id, pageNumber: n, chunkIndex: i, content, charCount: content.length }),
      );
      page = n;
      if (rows.length >= 200) await flush();
    }
    await flush();
    await pdf.cleanup().catch(() => {});

    if (page < total) {
      revalidatePath(PATH);
      return { ok: true, done: false, pagesDone: page, pagesTotal: total };
    }

    const [{ n: chunks }] = await db
      .select({ n: count() })
      .from(t.resourceChunks)
      .where(eq(t.resourceChunks.resourceId, id));
    await update(db, id, {
      status: chunks ? "ready" : "no_text",
      chunkCount: chunks,
      error: chunks ? null : "No selectable text found. Scanned pages need OCR, which isn't set up.",
      processedAt: new Date(),
    });
    revalidatePath(PATH);
    return { ok: true, done: true, pagesDone: page, pagesTotal: total };
  } catch (err) {
    const text = message(err, "Processing failed. Use Re-process to try again.");
    if (db && !(err instanceof R2NotConfiguredError)) {
      await update(db!, id, { status: "failed", error: text }).catch((e) => console.error(e));
      revalidatePath(PATH);
    }
    return { ok: false, error: text };
  }
}

/** Clears the extracted text and starts processing again from page 1. */
export async function reprocessResource(id: string): Promise<Result> {
  try {
    const { db } = await admin();
    const r = await loadResource(db, id);
    if (r.status === "uploading") return { ok: false, error: "This file hasn't finished uploading." };
    await db.delete(t.resourceChunks).where(eq(t.resourceChunks.resourceId, id));
    await update(db, id, { status: "pending", pagesDone: 0, chunkCount: 0, error: null, processedAt: null });
    revalidatePath(PATH);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Removes the file from the bucket, then the resource and its chunks. */
export async function deleteResource(id: string): Promise<Result> {
  try {
    const { db } = await admin();
    const r = await loadResource(db, id);
    await deleteObject(r.storageKey);
    await db.delete(t.resources).where(eq(t.resources.id, id));
    revalidatePath(PATH);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}
