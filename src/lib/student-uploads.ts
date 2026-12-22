import "server-only";
import { ANSWER_FILE_MAX_BYTES, ANSWER_FILE_MAX_COUNT, ANSWER_FILE_TYPES } from "@/lib/answer-files";
import { DOUBT_FILE_MAX_BYTES, DOUBT_FILE_MAX_COUNT, DOUBT_FILE_TYPES } from "@/lib/doubt-files";
import { deleteObject, getObjectBytes, headObject, presignDownload } from "@/lib/r2";

/*
 * Files students upload from their dashboard (doubt attachments, handwritten
 * test answers) live in the private Cloudflare R2 bucket under
 *   {area}/{user_id}/{upload_id}/{n}-{file name}     (area: doubts | attempts | replies)
 * doubts and attempts are students' own folders; replies holds the files
 * teachers attach to their answers on doubts.
 * The browser uploads with a short-lived signed URL from the server, the
 * server then checks each object before attaching it, and viewers get
 * short-lived signed links only after lib/permissions has allowed the row.
 */

export type UploadArea = "doubts" | "tests" | "replies";

export const UPLOAD_RULES: Record<UploadArea, { types: Record<string, string>; maxBytes: number; maxCount: number; prefix: string }> = {
  doubts: { types: DOUBT_FILE_TYPES, maxBytes: DOUBT_FILE_MAX_BYTES, maxCount: DOUBT_FILE_MAX_COUNT, prefix: "doubts" },
  tests: { types: ANSWER_FILE_TYPES, maxBytes: ANSWER_FILE_MAX_BYTES, maxCount: ANSWER_FILE_MAX_COUNT, prefix: "attempts" },
  replies: { types: DOUBT_FILE_TYPES, maxBytes: DOUBT_FILE_MAX_BYTES, maxCount: DOUBT_FILE_MAX_COUNT, prefix: "replies" },
};

/** Who may upload to each area: students to their own folders, teachers and admins to replies. */
export function canUploadTo(area: UploadArea, role: string) {
  return area === "replies" ? role === "teacher" || role === "admin" : role === "student";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uploadFolder(userId: string, area: UploadArea, uploadId: string) {
  return `${UPLOAD_RULES[area].prefix}/${userId}/${uploadId}`;
}

export type StoredFile = { storage_path: string; file_name: string; content_type: string; size_bytes: number };

/**
 * Checks that each uploaded object is in this user's folder for this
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

/**
 * One-hour signed view links for rows the viewer was already allowed to read
 * (the caller checked lib/permissions first).
 */
export async function viewLinks(rows: { storage_path: string; content_type: string; file_name: string }[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(
    rows.map(async (r) => {
      try {
        out.set(r.storage_path, await presignDownload(r.storage_path, r.content_type, r.file_name, 3600));
      } catch (err) {
        console.error("R2 link failed", err);
      }
    }),
  );
  return out;
}

/** The bytes of a stored file. Server-side only; callers check access first. */
export async function readStoredFile(path: string): Promise<Buffer | null> {
  try {
    return Buffer.from(await getObjectBytes(path));
  } catch (err) {
    console.error("Couldn't read stored file", err);
    return null;
  }
}
