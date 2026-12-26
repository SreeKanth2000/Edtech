import Link from "@/components/app-link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { PageHeader } from "@/components/app-shell";
import { getDb, t } from "@/db";
import type { AiTool } from "@/lib/ai-course";
import { requireRole } from "@/lib/auth";
import { canUseAiAssistant } from "@/lib/permissions";
import { AiDrafts, loadAiSection } from "./ai-section";
import { ChatCta, chatHref } from "../chat/link";
import { sectionPath } from "./tools";

type Copy = { title: string; description: string; what: string; empty: { title: string; body: string } };

/** A course section built on one AI tool: its drafts and their editor (new ones are made in the course chat). */
export function toolPage(tool: AiTool, copy: Copy) {
  return async function ToolPage({
    params,
    searchParams,
  }: {
    params: Promise<{ courseId: string }>;
    searchParams: Promise<{ draft?: string; generate?: string; chapter?: string }>;
  }) {
    const [{ courseId }, { draft, generate, chapter }] = await Promise.all([params, searchParams]);
    if (generate === "1" && tool !== "ask") redirect(chatHref(courseId, tool, { chapter }));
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
        {tool !== "ask" && <ChatCta courseId={courseId} tool={tool} what={copy.what} />}
        <AiDrafts courseId={courseId} data={data} path={path} heading={copy.title} empty={copy.empty} />
      </>
    );
  };
}
