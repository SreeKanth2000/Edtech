"use client";

import { startUpload } from "@/lib/upload-actions";
import type { UploadArea } from "@/lib/student-uploads";

export type UploadedFiles = { uploadId: string; files: { name: string; key: string }[] };

/**
 * Uploads files straight from the browser to the private R2 bucket using
 * signed URLs from the server. Throws an Error with a message to show.
 */
export async function uploadFiles(
  area: UploadArea,
  files: File[],
  typeOf: (f: File) => string,
  onStatus: (message: string) => void,
): Promise<UploadedFiles> {
  const start = await startUpload(
    area,
    files.map((f) => ({ name: f.name, type: typeOf(f), size: f.size })),
  );
  if (!start.ok) throw new Error(start.error);

  const out: UploadedFiles["files"] = [];
  for (const [i, file] of files.entries()) {
    onStatus(`Uploading ${i + 1} of ${files.length}…`);
    const u = start.uploads[i];
    const res = await fetch(u.url, { method: "PUT", headers: { "Content-Type": u.contentType }, body: file }).catch(() => null);
    if (!res || !res.ok) throw new Error(`"${file.name}" couldn't be uploaded. Please try again.`);
    out.push({ name: file.name, key: u.key });
  }
  return { uploadId: start.uploadId, files: out };
}
