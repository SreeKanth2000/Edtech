import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { PageHeader } from "@/components/app-shell";
import { getDb, t } from "@/db";
import type { AiTool } from "@/lib/ai-course";
import { requireRole } from "@/lib/auth";
import { canUseAiAssistant } from "@/lib/permissions";
import { AiDrafts, AiGenerate, generateLabel, loadAiSection } from "./ai-section";
import { sectionPath } from "./tools";

type Copy = { title: string; description: string; empty: { title: string; body: string } };

/** A course section built on one AI tool: Generate with AI, then the drafts and their editor. */
export function toolPage(tool: AiTool, copy: Copy) {
  return async function ToolPage({
    params,
    searchParams,
  }: {
    params: Promise<{ courseId: string }>;
    searchParams: Promise<{ draft?: string; generate?: string }>;
  }) {
    const [{ courseId }, { draft, generate }] = await Promise.all([params, searchParams]);
    const user = await requireRole("teacher");
    const db = getDb();
    if (!(await canUseAiAssistant(db, { id: user.id, role: user.role }, courseId))) notFound();
    const [course, data] = await Promise.all([
      db.select({ title: t.courses.title }).from(t.courses).where(eq(t.courses.id, courseId)).get(),
      loadAiSection(db, user.id, courseId, [tool], draft),
    ]);
    const path = sectionPath(courseId, tool);
    return (
      <>
        <nav className="mb-4 text-sm text-muted">
          <Link href={`/teach/courses/${courseId}`} className="hover:text-ink">← {course?.title ?? "Course"}</Link>
        </nav>
        <PageHeader title={copy.title} description={copy.description} />
        <AiGenerate courseId={courseId} data={data} tools={[tool]} returnTo={path} defaultOpen={generate === "1" || data.drafts.length === 0} />
        <AiDrafts courseId={courseId} data={data} path={path} heading={copy.title} empty={{ ...copy.empty, body: copy.empty.body.replace("Generate with AI", generateLabel(data.ai)) }} />
      </>
    );
  };
}
