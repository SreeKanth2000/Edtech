"use server";

import { randomUUID } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { safeFileName } from "@/lib/doubt-files";
import { isR2Configured, presignUpload } from "@/lib/r2";
import { UPLOAD_RULES, uploadFolder, type UploadArea } from "@/lib/student-uploads";

export type StartUploadResult =
  | { ok: true; uploadId: string; uploads: { key: string; url: string; contentType: string }[] }
  | { ok: false; error: string };

/**
 * Signs one short-lived upload URL per file, each for an object in the
 * signed-in student's own folder in the private R2 bucket. Types, sizes and
 * the number of files are checked here and again after the upload.
 */
export async function startUpload(area: UploadArea, files: { name: string; type: string; size: number }[]): Promise<StartUploadResult> {
  try {
    const user = await requireRole("student");
    const rules = UPLOAD_RULES[area];
    if (!rules) return { ok: false, error: "Upload failed." };
    if (!Array.isArray(files) || files.length === 0) return { ok: false, error: "Choose a file." };
    if (files.length > rules.maxCount) return { ok: false, error: `Attach up to ${rules.maxCount} files.` };
    for (const f of files) {
      if (!rules.types[f.type]) return { ok: false, error: `"${f.name}" isn't an allowed file type.` };
      if (!(f.size > 0) || f.size > rules.maxBytes) return { ok: false, error: `"${f.name}" must be ${rules.maxBytes / 1024 / 1024} MB or smaller.` };
    }
    if (!isR2Configured()) return { ok: false, error: "File uploads aren't set up yet. Post without files, or tell your teacher." };

    const uploadId = randomUUID();
    const folder = uploadFolder(user.id, area, uploadId);
    const uploads = await Promise.all(
      files.map(async (f, i) => {
        const key = `${folder}/${i + 1}-${safeFileName(f.name)}`;
        return { key, url: await presignUpload(key, f.type, 900), contentType: f.type };
      }),
    );
    return { ok: true, uploadId, uploads };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Couldn't start the upload. Please try again." };
  }
}
