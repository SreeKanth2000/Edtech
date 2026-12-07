"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { extractText, getDocumentProxy } from "unpdf";
import { requireRole } from "@/lib/auth";
import { deleteObject, getObjectBytes, headObject, presignUpload, R2NotConfiguredError } from "@/lib/r2";
import { chunkPage, cleanPageText } from "@/lib/resources/chunk";
import { createClient } from "@/lib/supabase/server";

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
  const supabase = await createClient();
  return { user, supabase };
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

type Supabase = Awaited<ReturnType<typeof admin>>["supabase"];

async function loadResource(supabase: Supabase, id: string) {
  const { data, error } = await supabase
    .from("resources")
    .select("id, kind, storage_key, status, pages_total, pages_done")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new UserError("Resource not found.");
  return data as { id: string; kind: "pdf" | "image"; storage_key: string; status: string; pages_total: number | null; pages_done: number };
}

async function update(supabase: Supabase, id: string, fields: Record<string, unknown>) {
  const { error } = await supabase.from("resources").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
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
    const { user, supabase } = await admin();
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
    const storageKey = `resources/${id}/${safeName(input.fileName)}`;
    const uploadUrl = await presignUpload(storageKey, input.contentType);

    const { error } = await supabase.from("resources").insert({
      id,
      title,
      subject,
      grade,
      kind,
      file_name: input.fileName.slice(0, 255),
      content_type: input.contentType,
      size_bytes: input.size,
      storage_key: storageKey,
      status: "uploading",
      uploaded_by: user.id,
    });
    if (error) throw error;
    revalidatePath(PATH);
    return { ok: true, id, uploadUrl };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Step 2: confirms the file reached the bucket, then queues it for processing. */
export async function finishUpload(id: string): Promise<Result> {
  try {
    const { supabase } = await admin();
    const r = await loadResource(supabase, id);
    if (r.status !== "uploading") return { ok: true };
    const head = await headObject(r.storage_key);
    if (!head) {
      await update(supabase, id, { status: "failed", error: "The file never reached storage. Delete this entry and upload again." });
      revalidatePath(PATH);
      return { ok: false, error: "The upload didn't reach storage. Check the R2 bucket's CORS settings allow this site, then try again." };
    }
    if (head.size > MAX_BYTES) {
      await deleteObject(r.storage_key);
      await update(supabase, id, { status: "failed", error: "File is larger than 100 MB." });
      revalidatePath(PATH);
      return { ok: false, error: "That file is larger than 100 MB." };
    }
    await update(supabase, id, { status: "pending", size_bytes: head.size, error: null });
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
  let supabase: Supabase | null = null;
  try {
    const ctx = await admin();
    supabase = ctx.supabase;
    const r = await loadResource(supabase, id);

    if (r.status === "ready" || r.status === "no_text") return { ok: true, done: true, pagesDone: r.pages_done, pagesTotal: r.pages_total };
    if (r.status === "uploading") return { ok: false, error: "This file hasn't finished uploading." };
    if (r.status === "failed") return { ok: false, error: "Processing failed. Use Re-process to try again." };

    if (r.kind === "image") {
      await update(supabase, id, {
        status: "no_text",
        error: "Stored. Text isn't extracted from images yet (that needs OCR).",
        processed_at: new Date().toISOString(),
      });
      revalidatePath(PATH);
      return { ok: true, done: true, pagesDone: 0, pagesTotal: null };
    }

    if (r.status === "pending") await update(supabase, id, { status: "processing", error: null });

    const bytes = await getObjectBytes(r.storage_key);
    let pdf;
    try {
      pdf = await getDocumentProxy(bytes);
    } catch (err) {
      console.error(err);
      throw new UserError("Couldn't open this PDF. It may be damaged or password-protected.");
    }
    const total = pdf.numPages;
    if (r.pages_total !== total) await update(supabase, id, { pages_total: total });

    let page = r.pages_done;
    let rows: { resource_id: string; page_number: number; chunk_index: number; content: string; char_count: number }[] = [];
    const flush = async () => {
      if (rows.length > 0) {
        const { error } = await supabase!
          .from("resource_chunks")
          .upsert(rows, { onConflict: "resource_id,page_number,chunk_index", ignoreDuplicates: true });
        if (error) throw error;
        rows = [];
      }
      await update(supabase!, id, { pages_done: page });
    };

    // Always do at least one page per call, so a slow download can't stall progress.
    while (page < total && (page === r.pages_done || Date.now() - started < TIME_BUDGET_MS)) {
      const n = page + 1;
      const { text } = await extractText(pdf, { pages: [n] });
      chunkPage(cleanPageText(text[0] ?? "")).forEach((content, i) =>
        rows.push({ resource_id: id, page_number: n, chunk_index: i, content, char_count: content.length }),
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

    const { count, error: countErr } = await supabase
      .from("resource_chunks")
      .select("id", { count: "exact", head: true })
      .eq("resource_id", id);
    if (countErr) throw countErr;
    await update(supabase, id, {
      status: count ? "ready" : "no_text",
      chunk_count: count ?? 0,
      error: count ? null : "No selectable text found. Scanned pages need OCR, which isn't set up.",
      processed_at: new Date().toISOString(),
    });
    revalidatePath(PATH);
    return { ok: true, done: true, pagesDone: page, pagesTotal: total };
  } catch (err) {
    const text = message(err, "Processing failed. Use Re-process to try again.");
    if (supabase && !(err instanceof R2NotConfiguredError)) {
      await update(supabase, id, { status: "failed", error: text }).catch((e) => console.error(e));
      revalidatePath(PATH);
    }
    return { ok: false, error: text };
  }
}

/** Clears the extracted text and starts processing again from page 1. */
export async function reprocessResource(id: string): Promise<Result> {
  try {
    const { supabase } = await admin();
    const r = await loadResource(supabase, id);
    if (r.status === "uploading") return { ok: false, error: "This file hasn't finished uploading." };
    const { error } = await supabase.from("resource_chunks").delete().eq("resource_id", id);
    if (error) throw error;
    await update(supabase, id, { status: "pending", pages_done: 0, chunk_count: 0, error: null, processed_at: null });
    revalidatePath(PATH);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Removes the file from the bucket, then the resource and its chunks. */
export async function deleteResource(id: string): Promise<Result> {
  try {
    const { supabase } = await admin();
    const r = await loadResource(supabase, id);
    await deleteObject(r.storage_key);
    const { error } = await supabase.from("resources").delete().eq("id", id);
    if (error) throw error;
    revalidatePath(PATH);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}
