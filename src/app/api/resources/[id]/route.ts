import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { canManageCourseResources } from "@/lib/permissions";
import { isR2Configured, presignDownload } from "@/lib/r2";

/**
 * Opens a course resource for its teachers and admins: a short-lived signed
 * link to the original file, at ?page=N for PDFs (the browser's viewer jumps there).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return new Response("Please sign in.", { status: 401 });
  const db = getDb();
  const r = await db
    .select({ courseId: t.courseResources.courseId, storageKey: t.courseResources.storageKey, contentType: t.courseResources.contentType, fileName: t.courseResources.fileName, kind: t.courseResources.kind })
    .from(t.courseResources)
    .where(eq(t.courseResources.id, id))
    .get();
  if (!r || !(await canManageCourseResources(db, { id: user.id, role: user.role }, r.courseId))) return new Response("Not found.", { status: 404 });
  if (!isR2Configured()) return new Response("File storage isn't set up.", { status: 503 });
  const url = await presignDownload(r.storageKey, r.contentType, r.fileName);
  const page = Number(new URL(req.url).searchParams.get("page"));
  const at = r.kind === "pdf" && Number.isInteger(page) && page > 0 ? `#page=${page}` : "";
  return new Response(null, { status: 302, headers: { Location: url + at, "Cache-Control": "no-store" } });
}
