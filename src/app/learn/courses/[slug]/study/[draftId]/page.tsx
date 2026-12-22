import type { Metadata } from "next";
import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { PageHeader } from "@/components/app-shell";
import { getDb, t } from "@/db";
import type { FlashcardsContent, NotesContent } from "@/lib/ai-course";
import { requireRole } from "@/lib/auth";
import { canReadPublishedAiDraft } from "@/lib/permissions";
import { FlashcardDeck } from "./flashcards";

export const metadata: Metadata = { title: "Study" };

export default async function StudyPage({ params }: { params: Promise<{ slug: string; draftId: string }> }) {
  const { slug, draftId } = await params;
  const user = await requireRole("student");
  const db = getDb();
  const course = await db.select({ id: t.courses.id, title: t.courses.title }).from(t.courses).where(eq(t.courses.slug, slug)).get();
  if (!course) notFound();
  const draft = await db.select().from(t.aiDrafts).where(and(eq(t.aiDrafts.id, draftId), eq(t.aiDrafts.courseId, course.id))).get();
  // Published notes or flashcards, for students enrolled in this course; anything else is a 404.
  if (!draft || !(await canReadPublishedAiDraft(db, { id: user.id, role: user.role }, draft))) notFound();
  if (draft.tool !== "notes" && draft.tool !== "flashcards") notFound();

  const sources = draft.sources;
  const docs = [...new Map(sources.map((s) => [`${s.resourceId}:${s.page}`, s])).values()];

  return (
    <>
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/learn/courses/${slug}`} className="hover:text-ink">← {course.title}</Link>
      </nav>
      <PageHeader title={draft.title} description={draft.tool === "notes" ? "Study notes from your teacher" : "Flashcards from your teacher: tap a card to turn it over"} />

      {draft.tool === "notes" ? (
        <article className="max-w-3xl space-y-8">
          {(draft.content as NotesContent).sections.map((s, i) => (
            <section key={i} className="rise-in" style={{ "--i": Math.min(i, 10) } as React.CSSProperties}>
              <h2 className="mb-2 font-display text-2xl font-semibold">{s.heading}</h2>
              <div className="space-y-2 text-[15px] leading-relaxed">
                {s.body.split(/\n{2,}/).map((para, j) =>
                  /^\s*[-•]/.test(para) ? (
                    <ul key={j} className="list-disc space-y-1 pl-5">
                      {para
                        .split("\n")
                        .map((l) => l.replace(/^\s*[-•]\s?/, "").trim())
                        .filter(Boolean)
                        .map((l, k) => (
                          <li key={k}>{l}</li>
                        ))}
                    </ul>
                  ) : (
                    <p key={j} className="whitespace-pre-line">{para}</p>
                  ),
                )}
              </div>
            </section>
          ))}
        </article>
      ) : (
        <FlashcardDeck cards={(draft.content as FlashcardsContent).cards.map((c) => ({ front: c.front, back: c.back }))} />
      )}

      {docs.length > 0 && (
        <footer className="mt-10 max-w-3xl border-t border-line pt-4 text-sm text-muted">
          <p className="mb-1 font-semibold">Based on</p>
          <ul className="space-y-0.5">
            {docs.map((s) => (
              <li key={`${s.resourceId}:${s.page}`}>
                {s.title}, {s.pageLabel}
              </li>
            ))}
          </ul>
        </footer>
      )}
    </>
  );
}
