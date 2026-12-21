import "server-only";
import { asc, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { ANSWER_FILE_TYPES } from "@/lib/answer-files";
import type { AttachmentLink } from "@/lib/doubt-files";
import { viewLinks } from "@/lib/student-uploads";

/**
 * Handwritten-answer files for these attempts, grouped by attemptId, each with a one-hour signed link.
 * Callers pass only ids the viewer may read (checked with lib/permissions).
 */
export async function attemptFilesFor(db: Db, ids: string[]): Promise<Record<string, AttachmentLink[]>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select({ id: t.assessmentAttemptFiles.id, owner: t.assessmentAttemptFiles.attemptId, storage_path: t.assessmentAttemptFiles.storagePath, file_name: t.assessmentAttemptFiles.fileName, content_type: t.assessmentAttemptFiles.contentType })
    .from(t.assessmentAttemptFiles)
    .where(inArray(t.assessmentAttemptFiles.attemptId, ids))
    .orderBy(asc(t.assessmentAttemptFiles.storagePath));
  if (rows.length === 0) return {};

  const urlFor = await viewLinks(rows);
  const out: Record<string, AttachmentLink[]> = {};
  for (const r of rows) {
    (out[r.owner] ??= []).push({
      id: r.id,
      name: r.file_name,
      kind: ANSWER_FILE_TYPES[r.content_type] ?? "File",
      url: urlFor.get(r.storage_path) ?? null,
    });
  }
  return out;
}
