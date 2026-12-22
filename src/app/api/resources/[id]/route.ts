import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { canSeeCourseResource, canStudentOpenResource } from "@/lib/permissions";
import { isR2Configured, presignDownload } from "@/lib/r2";

/**
 * Opens a course resource: a short-lived signed link to the original file,
 * at ?page=N for PDFs (the browser's viewer jumps there), or as a download
 * with ?download=1. For whoever canSeeCourseResource, and for students whose
 * batch it's shared with (switched on).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in.", { status: 401 });
  const db = getDb();
  const r = await db
    .select({ id: t.courseResources.id, courseId: t.courseResources.courseId, scope: t.courseResources.scope, uploadedBy: t.courseResources.uploadedBy, status: t.courseResources.status, storageKey: t.courseResources.storageKey, contentType: t.courseResources.contentType, fileName: t.courseResources.fileName, kind: t.courseResources.kind })
    .from(t.courseResources)
    .where(eq(t.courseResources.id, id))
    .get();
  const actor = { id: user.id, role: user.role };
  if (!r || !((await canSeeCourseResource(db, actor, r)) || (await canStudentOpenResource(db, actor, r)))) return new Response("Not found.", { status: 404 });
  if (!isR2Configured()) return new Response("File storage isn't set up.", { status: 503 });
  const params_ = new URL(req.url).searchParams;
  const url = await presignDownload(r.storageKey, r.contentType, r.fileName, 300, params_.get("download") === "1");
  const page = Number(params_.get("page"));
  const at = r.kind === "pdf" && Number.isInteger(page) && page > 0 ? `#page=${page}` : "";
  return new Response(null, { status: 302, headers: { Location: url + at, "Cache-Control": "no-store" } });
}
