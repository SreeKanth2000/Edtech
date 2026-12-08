import "server-only";
import { createClient } from "@/lib/supabase/server";
import { ANSWER_FILE_TYPES } from "@/lib/answer-files";
import type { AttachmentLink } from "@/lib/doubt-files";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Handwritten-answer files for these attempts, grouped by attempt, each with
 * a one-hour signed link. Uses the viewer's session, so RLS decides access.
 */
export async function attemptFilesFor(supabase: Supabase, attemptIds: string[]): Promise<Record<string, AttachmentLink[]>> {
  if (attemptIds.length === 0) return {};
  const { data: rows } = await supabase
    .from("assessment_attempt_files")
    .select("id, attempt_id, storage_path, file_name, content_type")
    .in("attempt_id", attemptIds)
    .order("storage_path");
  if (!rows || rows.length === 0) return {};

  const { data: signed } = await supabase.storage
    .from("submissions")
    .createSignedUrls(rows.map((r) => r.storage_path as string), 3600);
  const urlFor = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const out: Record<string, AttachmentLink[]> = {};
  for (const r of rows) {
    (out[r.attempt_id as string] ??= []).push({
      id: r.id as string,
      name: r.file_name as string,
      kind: ANSWER_FILE_TYPES[r.content_type as string] ?? "File",
      url: urlFor.get(r.storage_path as string) ?? null,
    });
  }
  return out;
}
