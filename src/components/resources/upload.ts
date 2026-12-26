"use client";

import { finishCourseUpload, processCourseResource, startCourseUpload } from "@/lib/resources/actions";

/*
 * Browser side of a course upload: ask the server for a signed URL, PUT the
 * file straight to R2, confirm, then keep calling the processor (a few seconds
 * of pages per call) until the text is read and indexed.
 */

export const ACCEPT = ".pdf,.docx,.pptx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain";
export const MAX_BYTES = 50 * 1024 * 1024;

export const titleFromFile = (name: string) => name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

/** Some browsers leave .docx/.pptx/.txt types blank; fill them in from the extension. */
function typeOf(file: File) {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  return ext === "pdf"
    ? "application/pdf"
    : ext === "docx"
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : ext === "pptx"
        ? "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        : ext === "txt"
          ? "text/plain"
          : "";
}

function putFile(url: string, file: File, type: string, onProgress: (pct: number) => void) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

export type Progress = { phase: "upload" | "read"; pct: number; label: string };

export async function processUntilDone(courseId: string, id: string, onProgress: (p: Progress) => void) {
  for (let i = 0; i < 2000; i++) {
    const res = await processCourseResource(courseId, id);
    if (!res.ok) return res;
    const pct = res.pagesTotal ? Math.round((100 * res.pagesDone) / res.pagesTotal) : 0;
    onProgress({ phase: "read", pct, label: res.pagesTotal ? `Reading… ${res.pagesDone} of ${res.pagesTotal}` : "Reading…" });
    if (res.done) return { ok: true as const };
  }
  return { ok: false as const, error: "Reading is taking too long. Use Continue to resume." };
}

export async function uploadCourseFile(
  input: { courseId: string; chapterId: string | null; lessonId?: string | null; title: string; file: File; category?: string; level?: string | null },
  onProgress: (p: Progress) => void,
  onUploaded?: () => void,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const type = typeOf(input.file);
  if (input.file.size > MAX_BYTES) return { ok: false, error: "Files must be 50 MB or smaller." };
  onProgress({ phase: "upload", pct: 0, label: "Preparing…" });
  const start = await startCourseUpload({
    courseId: input.courseId,
    chapterId: input.chapterId,
    lessonId: input.lessonId ?? null,
    title: input.title,
    fileName: input.file.name,
    contentType: type,
    size: input.file.size,
    category: input.category,
    level: input.level,
  });
  if (!start.ok) return start;
  const sent = await putFile(start.uploadUrl, input.file, type, (pct) => onProgress({ phase: "upload", pct, label: `Uploading… ${pct}%` }));
  const finished = await finishCourseUpload(input.courseId, start.id);
  if (!sent || !finished.ok) return { ok: false, error: finished.ok ? "The upload failed. Check the R2 bucket's CORS settings allow this site." : finished.error };
  onUploaded?.();
  const done = await processUntilDone(input.courseId, start.id, onProgress);
  return done.ok ? { ok: true, id: start.id } : done;
}
