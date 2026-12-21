import "server-only";
import { asc, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { DOUBT_FILE_TYPES, type AttachmentLink } from "@/lib/doubt-files";
import { viewLinks } from "@/lib/student-uploads";

/**
 * Attachments for these doubts, grouped by doubtId, each with a one-hour signed link.
 * Callers pass only ids the viewer may read (checked with lib/permissions).
 */
export async function attachmentsFor(db: Db, ids: string[]): Promise<Record<string, AttachmentLink[]>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select({ id: t.doubtAttachments.id, owner: t.doubtAttachments.doubtId, storage_path: t.doubtAttachments.storagePath, file_name: t.doubtAttachments.fileName, content_type: t.doubtAttachments.contentType })
    .from(t.doubtAttachments)
    .where(inArray(t.doubtAttachments.doubtId, ids))
    .orderBy(asc(t.doubtAttachments.createdAt));
  if (rows.length === 0) return {};

  const urlFor = await viewLinks(rows);
  const out: Record<string, AttachmentLink[]> = {};
  for (const r of rows) {
    (out[r.owner] ??= []).push({
      id: r.id,
      name: r.file_name,
      kind: DOUBT_FILE_TYPES[r.content_type] ?? "File",
      url: urlFor.get(r.storage_path) ?? null,
    });
  }
  return out;
}
