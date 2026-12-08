import "server-only";
import { createClient } from "@/lib/supabase/server";
import { DOUBT_FILE_TYPES, type AttachmentLink } from "@/lib/doubt-files";
import { viewLinks } from "@/lib/student-uploads";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Attachments for these doubts, grouped by doubt, each with a one-hour signed
 * link. Uses the viewer's session, so table RLS decides who sees what.
 */
export async function attachmentsFor(supabase: Supabase, doubtIds: string[]): Promise<Record<string, AttachmentLink[]>> {
  if (doubtIds.length === 0) return {};
  const { data: rows } = await supabase
    .from("doubt_attachments")
    .select("id, doubt_id, storage_path, file_name, content_type")
    .in("doubt_id", doubtIds)
    .order("created_at");
  if (!rows || rows.length === 0) return {};

  const urlFor = await viewLinks(supabase, "doubts", rows as { storage_path: string; content_type: string; file_name: string }[]);

  const out: Record<string, AttachmentLink[]> = {};
  for (const r of rows) {
    (out[r.doubt_id as string] ??= []).push({
      id: r.id as string,
      name: r.file_name as string,
      kind: DOUBT_FILE_TYPES[r.content_type as string] ?? "File",
      url: urlFor.get(r.storage_path as string) ?? null,
    });
  }
  return out;
}
