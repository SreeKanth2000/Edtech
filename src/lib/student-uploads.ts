import "server-only";
import { ANSWER_FILE_MAX_BYTES, ANSWER_FILE_MAX_COUNT, ANSWER_FILE_TYPES } from "@/lib/answer-files";
import { DOUBT_FILE_MAX_BYTES, DOUBT_FILE_MAX_COUNT, DOUBT_FILE_TYPES } from "@/lib/doubt-files";
import { deleteObject, getObjectBytes, headObject, presignDownload } from "@/lib/r2";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/*
 * Files students upload from their dashboard (doubt attachments, handwritten
 * test answers) live in the private Cloudflare R2 bucket under
 *   {student_id}/r2/{area}/{upload_id}/{n}-{file name}
 * The browser uploads with a short-lived signed URL from the server, the
 * server then checks each object before attaching it, and viewers get
 * short-lived signed links only after RLS has let them read the row.
 * Files uploaded before the move to R2 stay in Supabase Storage; their paths
 * have no "r2" segment and are still served from there.
 */

export type UploadArea = "doubts" | "tests";

export const UPLOAD_RULES: Record<UploadArea, { types: Record<string, string>; maxBytes: number; maxCount: number; bucket: string }> = {
  doubts: { types: DOUBT_FILE_TYPES, maxBytes: DOUBT_FILE_MAX_BYTES, maxCount: DOUBT_FILE_MAX_COUNT, bucket: "doubts" },
  tests: { types: ANSWER_FILE_TYPES, maxBytes: ANSWER_FILE_MAX_BYTES, maxCount: ANSWER_FILE_MAX_COUNT, bucket: "submissions" },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uploadFolder(userId: string, area: UploadArea, uploadId: string) {
  return `${userId}/r2/${area}/${uploadId}`;
}

/** True for objects stored in R2 (rather than in Supabase Storage before the move). */
export function isR2Key(path: string) {
  return path.split("/")[1] === "r2";
}

export type StoredFile = { storage_path: string; file_name: string; content_type: string; size_bytes: number };

/**
 * Checks that each uploaded object is in this student's folder for this
 * upload, with an allowed type and size. Bad objects are deleted.
 */
export async function verifyUploads(
  userId: string,
  area: UploadArea,
  uploadId: string,
  files: { name: string; key: string }[],
): Promise<{ ok: true; rows: StoredFile[] } | { ok: false; error: string }> {
  const rules = UPLOAD_RULES[area];
  if (files.length === 0) return { ok: true, rows: [] };
  if (files.length > rules.maxCount) return { ok: false, error: `Attach up to ${rules.maxCount} files.` };
  if (!UUID.test(uploadId)) return { ok: false, error: "Upload failed. Please attach the files again." };

  const folder = uploadFolder(userId, area, uploadId);
  const rows: StoredFile[] = [];
  for (const f of files) {
    const rest = f.key.startsWith(`${folder}/`) ? f.key.slice(folder.length + 1) : "";
    if (!rest || rest.includes("/")) return { ok: false, error: `"${f.name}" didn't upload. Please attach it again.` };
    const head = await headObject(f.key);
    if (!head) return { ok: false, error: `"${f.name}" didn't upload. Please attach it again.` };
    const type = head.contentType.split(";")[0].trim();
    if (!rules.types[type] || !(head.size > 0) || head.size > rules.maxBytes) {
      await deleteObject(f.key).catch(() => {});
      return {
        ok: false,
        error: !rules.types[type] ? `"${f.name}" isn't an allowed file type.` : `"${f.name}" must be ${rules.maxBytes / 1024 / 1024} MB or smaller.`,
      };
    }
    rows.push({ storage_path: f.key, file_name: f.name.slice(0, 200), content_type: type, size_bytes: head.size });
  }
  return { ok: true, rows };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * One-hour view links for rows the viewer was allowed to read (RLS already
 * applied). R2 objects get a signed R2 link; older files a Supabase one.
 */
export async function viewLinks(
  supabase: Supabase,
  area: UploadArea,
  rows: { storage_path: string; content_type: string; file_name: string }[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const old = rows.filter((r) => !isR2Key(r.storage_path)).map((r) => r.storage_path);
  if (old.length > 0) {
    const { data } = await supabase.storage.from(UPLOAD_RULES[area].bucket).createSignedUrls(old, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl);
  }
  await Promise.all(
    rows
      .filter((r) => isR2Key(r.storage_path))
      .map(async (r) => {
        try {
          out.set(r.storage_path, await presignDownload(r.storage_path, r.content_type, r.file_name, 3600));
        } catch (err) {
          console.error("R2 link failed", err);
        }
      }),
  );
  return out;
}

/** The bytes of a stored file, wherever it is. Server-side only; callers check access first. */
export async function readStoredFile(area: UploadArea, path: string): Promise<Buffer | null> {
  try {
    if (isR2Key(path)) return Buffer.from(await getObjectBytes(path));
    const { data } = await createAdminClient().storage.from(UPLOAD_RULES[area].bucket).download(path);
    return data ? Buffer.from(await data.arrayBuffer()) : null;
  } catch (err) {
    console.error("Couldn't read stored file", err);
    return null;
  }
}
