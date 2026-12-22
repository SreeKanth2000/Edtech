import "server-only";
import { asc, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { t } from "@/db";
import { DOUBT_FILE_TYPES, type AttachmentLink } from "@/lib/doubt-files";
import { viewLinks } from "@/lib/student-uploads";

export type DoubtFiles = {
  /** Files on the question itself, by doubt id. */
  byDoubt: Record<string, AttachmentLink[]>;
  /** Files on a reply or follow-up, by reply id. */
  byReply: Record<string, AttachmentLink[]>;
};

/**
 * Attachments for these doubts and their replies, each with a one-hour signed link.
 * Callers pass only ids the viewer may read (checked with lib/permissions).
 */
export async function attachmentsFor(db: Db, ids: string[]): Promise<DoubtFiles> {
  const out: DoubtFiles = { byDoubt: {}, byReply: {} };
  if (ids.length === 0) return out;
  const rows = await db
    .select({
      id: t.doubtAttachments.id,
      doubt_id: t.doubtAttachments.doubtId,
      reply_id: t.doubtAttachments.replyId,
      storage_path: t.doubtAttachments.storagePath,
      file_name: t.doubtAttachments.fileName,
      content_type: t.doubtAttachments.contentType,
    })
    .from(t.doubtAttachments)
    .where(inArray(t.doubtAttachments.doubtId, ids))
    .orderBy(asc(t.doubtAttachments.createdAt));
  if (rows.length === 0) return out;

  const urlFor = await viewLinks(rows);
  for (const r of rows) {
    const link = { id: r.id, name: r.file_name, kind: DOUBT_FILE_TYPES[r.content_type] ?? "File", url: urlFor.get(r.storage_path) ?? null };
    if (r.reply_id) (out.byReply[r.reply_id] ??= []).push(link);
    else (out.byDoubt[r.doubt_id] ??= []).push(link);
  }
  return out;
}
