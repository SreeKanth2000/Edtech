"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/app-link";
import { Button, inputClass } from "@/components/ui";
import type { AiSource } from "@/db/schema";
import type { DraftContent } from "@/lib/ai-course";
import { deleteDraft, saveDraft, saveDraftToQuizBuilder, setDraftPublished } from "./actions";
import { statusLabel } from "@/lib/labels";
import { TOOL_INFO } from "./tools";
import { parseTableText, tableText } from "@/components/rich-text";

export type DraftView = {
  id: string;
  tool: keyof typeof TOOL_INFO;
  title: string;
  status: "chat" | "draft" | "approved" | "published";
  content: DraftContent;
  sources: AiSource[];
  assessmentId: string | null;
  chapterId: string | null;
  createdBy: string | null;
  createdAt: string;
  /** How it was built, when that matters: "built without AI because…", "3 questions came from the bank…". */
  notice: string | null;
};

const area = `${inputClass} min-h-20 py-2.5 text-sm`;
const line = `${inputClass} text-sm`;
const small = "rounded-lg px-2 py-1 text-xs font-semibold text-muted transition-colors hover:bg-line hover:text-ink";

/** [1] [3] chips linking an item to its sources. */
function Refs({ refs }: { refs: number[] }) {
  if (!refs.length) return null;
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {refs.map((r) => (
        <a
          key={r}
          href={`#src-${r}`}
          className="rounded-md bg-brand/10 px-1.5 text-[11px] font-semibold text-brand-strong transition-colors hover:bg-brand/20"
          aria-label={`Source ${r + 1}`}
        >
          {r + 1}
        </a>
      ))}
    </span>
  );
}

/** One editable item card with remove and reorder. */
function Item({
  index,
  total,
  onRemove,
  onMove,
  children,
  refs,
}: {
  index: number;
  total: number;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  children: React.ReactNode;
  refs: number[];
}) {
  return (
    <li className="rise-in rounded-2xl border border-line bg-bg/60 p-4" style={{ "--i": Math.min(index, 10) } as React.CSSProperties}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">
          {index + 1}
          <Refs refs={refs} />
        </span>
        <span className="flex gap-0.5">
          <button type="button" className={small} disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move up">
            ↑
          </button>
          <button type="button" className={small} disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Move down">
            ↓
          </button>
          <button type="button" className={`${small} hover:text-danger`} onClick={onRemove}>
            Remove
          </button>
        </span>
      </div>
      <div className="space-y-2">{children}</div>
    </li>
  );
}

function listOps<T>(items: T[], set: (next: T[]) => void) {
  return {
    update: (i: number, patch: Partial<T>) => set(items.map((it, j) => (j === i ? { ...it, ...patch } : it))),
    remove: (i: number) => set(items.filter((_, j) => j !== i)),
    move: (i: number, dir: -1 | 1) => {
      const next = [...items];
      const j = i + dir;
      if (j < 0 || j >= next.length) return;
      [next[i], next[j]] = [next[j], next[i]];
      set(next);
    },
  };
}

function Body({ content, set }: { content: DraftContent; set: (c: DraftContent) => void }) {
  switch (content.tool) {
    case "ask":
      return content.covered ? (
        <div className="space-y-3 text-[15px] leading-relaxed">
          <p className="font-semibold">{content.question}</p>
          <p className="whitespace-pre-line">
            {content.answer.map((a, i) => (
              <span key={i}>
                {a.text}
                <Refs refs={a.sources} />
              </span>
            ))}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="font-semibold">{content.question}</p>
          <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">{content.note}</p>
        </div>
      );
    case "quiz": {
      const L = listOps(content.questions, (questions) => set({ ...content, questions }));
      return (
        <ol className="space-y-3">
          {content.questions.map((q, i) => (
            <Item key={i} index={i} total={content.questions.length} onRemove={() => L.remove(i)} onMove={(d) => L.move(i, d)} refs={q.sources}>
              <textarea aria-label="Question" className={area} value={q.prompt} onChange={(e) => L.update(i, { prompt: e.target.value })} />
              {q.options.map((o, oi) => (
                <label key={oi} className="flex items-center gap-2">
                  <input type="radio" name={`correct-${i}`} checked={q.correct === oi} onChange={() => L.update(i, { correct: oi })} className="accent-[var(--brand-strong)]" aria-label={`Option ${oi + 1} is correct`} />
                  <input
                    aria-label={`Option ${oi + 1}`}
                    className={line}
                    value={o}
                    onChange={(e) => L.update(i, { options: q.options.map((x, xi) => (xi === oi ? e.target.value : x)) })}
                  />
                </label>
              ))}
              <textarea aria-label="Explanation" className={area} value={q.explanation} onChange={(e) => L.update(i, { explanation: e.target.value })} placeholder="Explanation" />
            </Item>
          ))}
        </ol>
      );
    }
    case "test": {
      const L = listOps(content.questions, (questions) => set({ ...content, questions }));
      return (
        <>
          <p className="mb-3 text-sm text-muted">
            {content.paper.name}
            {content.paper.duration ? ` · ${content.paper.duration}` : ""} · {content.questions.reduce((n, q) => n + q.marks, 0)} marks
          </p>
          <ol className="space-y-3">
            {content.questions.map((q, i) => (
              <Item key={i} index={i} total={content.questions.length} onRemove={() => L.remove(i)} onMove={(d) => L.move(i, d)} refs={q.sources}>
                <div className="flex gap-2">
                  <input aria-label="Number" className={`${line} w-20`} value={q.number} onChange={(e) => L.update(i, { number: e.target.value })} />
                  <input
                    aria-label="Marks"
                    type="number"
                    min={1}
                    max={50}
                    className={`${line} w-24`}
                    value={q.marks}
                    onChange={(e) => L.update(i, { marks: Math.max(1, Number(e.target.value) || 1) })}
                  />
                  <span className="self-center text-xs text-muted">marks · {statusLabel(q.type)}</span>
                </div>
                {(q.context !== undefined || q.table) && (
                  <>
                    <textarea aria-label="Context or data (shown once, before the parts)" className={area} value={q.context ?? ""} onChange={(e) => L.update(i, { context: e.target.value })} placeholder="Context or data, shown once before the parts" />
                    {q.table && (
                      <textarea
                        aria-label="Data table (one row per line, cells between | bars)"
                        className={`${area} font-mono text-xs`}
                        defaultValue={tableText(q.table)}
                        onBlur={(e) => L.update(i, { table: parseTableText(e.target.value) })}
                      />
                    )}
                  </>
                )}
                <textarea aria-label="Question" className={area} value={q.prompt} onChange={(e) => L.update(i, { prompt: e.target.value })} />
                {q.type === "mcq" &&
                  q.options.map((o, oi) => (
                    <label key={oi} className="flex items-center gap-2">
                      <input type="radio" name={`tcorrect-${i}`} checked={q.correct === oi} onChange={() => L.update(i, { correct: oi })} aria-label={`Option ${oi + 1} is correct`} />
                      <input aria-label={`Option ${oi + 1}`} className={line} value={o} onChange={(e) => L.update(i, { options: q.options.map((x, xi) => (xi === oi ? e.target.value : x)) })} />
                    </label>
                  ))}
                <textarea aria-label="Mark scheme" className={area} value={q.markScheme} onChange={(e) => L.update(i, { markScheme: e.target.value })} placeholder="Mark scheme" />
              </Item>
            ))}
          </ol>
        </>
      );
    }
    case "slides": {
      const L = listOps(content.slides, (slides) => set({ ...content, slides }));
      return (
        <ol className="grid gap-3 lg:grid-cols-2">
          {content.slides.map((s, i) => (
            <Item key={i} index={i} total={content.slides.length} onRemove={() => L.remove(i)} onMove={(d) => L.move(i, d)} refs={s.sources}>
              <div className="aspect-video overflow-hidden rounded-xl border border-line bg-surface p-4 shadow-sm">
                <input aria-label="Slide title" className="w-full bg-transparent font-display text-lg font-semibold focus:outline-none" value={s.title} onChange={(e) => L.update(i, { title: e.target.value })} />
                <textarea
                  aria-label="Bullets, one per line"
                  className="mt-2 h-[calc(100%-2.5rem)] w-full resize-none bg-transparent text-sm leading-relaxed focus:outline-none"
                  value={s.bullets.join("\n")}
                  onChange={(e) => L.update(i, { bullets: e.target.value.split("\n") })}
                />
              </div>
              <textarea aria-label="Speaker notes" className={area} value={s.notes} onChange={(e) => L.update(i, { notes: e.target.value })} placeholder="Speaker notes" />
            </Item>
          ))}
        </ol>
      );
    }
    case "flashcards": {
      const L = listOps(content.cards, (cards) => set({ ...content, cards }));
      return (
        <ol className="grid gap-3 md:grid-cols-2">
          {content.cards.map((c, i) => (
            <Item key={i} index={i} total={content.cards.length} onRemove={() => L.remove(i)} onMove={(d) => L.move(i, d)} refs={c.sources}>
              <input aria-label="Front" className={`${line} font-semibold`} value={c.front} onChange={(e) => L.update(i, { front: e.target.value })} />
              <textarea aria-label="Back" className={area} value={c.back} onChange={(e) => L.update(i, { back: e.target.value })} />
            </Item>
          ))}
        </ol>
      );
    }
    case "notes": {
      const L = listOps(content.sections, (sections) => set({ ...content, sections }));
      return (
        <ol className="space-y-3">
          {content.sections.map((s, i) => (
            <Item key={i} index={i} total={content.sections.length} onRemove={() => L.remove(i)} onMove={(d) => L.move(i, d)} refs={s.sources}>
              <input aria-label="Heading" className={`${line} font-semibold`} value={s.heading} onChange={(e) => L.update(i, { heading: e.target.value })} />
              <textarea aria-label="Body" className={`${area} min-h-40`} value={s.body} onChange={(e) => L.update(i, { body: e.target.value })} />
            </Item>
          ))}
        </ol>
      );
    }
    case "lesson_plan": {
      const O = listOps(content.objectives, (objectives) => set({ ...content, objectives }));
      const A = listOps(content.activities, (activities) => set({ ...content, activities }));
      const H = listOps(content.homework, (homework) => set({ ...content, homework }));
      const used = content.activities.reduce((n, a) => n + a.minutes, 0);
      return (
        <div className="space-y-6">
          <section>
            <h3 className="mb-2 font-display text-lg font-semibold">Objectives</h3>
            <ol className="space-y-3">
              {content.objectives.map((o, i) => (
                <Item key={i} index={i} total={content.objectives.length} onRemove={() => O.remove(i)} onMove={(d) => O.move(i, d)} refs={o.sources}>
                  <textarea aria-label="Objective" className={area} value={o.text} onChange={(e) => O.update(i, { text: e.target.value })} />
                </Item>
              ))}
            </ol>
          </section>
          <section>
            <h3 className="mb-2 font-display text-lg font-semibold">
              Activities <span className={`text-sm font-normal ${used === content.durationMinutes ? "text-muted" : "text-amber-700"}`}>{used} of {content.durationMinutes} minutes</span>
            </h3>
            <ol className="space-y-3">
              {content.activities.map((a, i) => (
                <Item key={i} index={i} total={content.activities.length} onRemove={() => A.remove(i)} onMove={(d) => A.move(i, d)} refs={a.sources}>
                  <div className="flex gap-2">
                    <input aria-label="Activity" className={`${line} font-semibold`} value={a.title} onChange={(e) => A.update(i, { title: e.target.value })} />
                    <input aria-label="Minutes" type="number" min={1} max={180} className={`${line} w-24`} value={a.minutes} onChange={(e) => A.update(i, { minutes: Math.max(1, Number(e.target.value) || 1) })} />
                  </div>
                  <textarea aria-label="Description" className={area} value={a.description} onChange={(e) => A.update(i, { description: e.target.value })} />
                </Item>
              ))}
            </ol>
          </section>
          <section>
            <h3 className="mb-2 font-display text-lg font-semibold">Homework</h3>
            <ol className="space-y-3">
              {content.homework.map((h, i) => (
                <Item key={i} index={i} total={content.homework.length} onRemove={() => H.remove(i)} onMove={(d) => H.move(i, d)} refs={h.sources}>
                  <textarea aria-label="Homework" className={area} value={h.text} onChange={(e) => H.update(i, { text: e.target.value })} />
                </Item>
              ))}
            </ol>
          </section>
        </div>
      );
    }
  }
}

async function downloadPptx(title: string, content: Extract<DraftContent, { tool: "slides" }>) {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";
  pres.title = title;
  for (const s of content.slides) {
    const slide = pres.addSlide();
    slide.addText(s.title, { x: 0.6, y: 0.4, w: 12.1, h: 1, fontSize: 30, bold: true, color: "1A2B4A", fontFace: "Calibri" });
    const bullets = s.bullets.map((b) => b.trim()).filter(Boolean);
    if (bullets.length) {
      slide.addText(
        bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
        { x: 0.8, y: 1.6, w: 11.7, h: 5.2, fontSize: 20, color: "333333", valign: "top", paraSpaceAfter: 8, fontFace: "Calibri" },
      );
    }
    if (s.notes.trim()) slide.addNotes(s.notes);
  }
  await pres.writeFile({ fileName: `${title.replace(/[^\w\- ]+/g, "").trim() || "slides"}.pptx` });
}

export function DraftEditor({
  courseId,
  draft,
  chapters,
  author,
  returnTo,
}: {
  courseId: string;
  draft: DraftView;
  chapters: { id: string; title: string }[];
  author: string | null;
  /** The section page to go back to after deleting. */
  returnTo: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(draft.title);
  const [content, setContent] = useState<DraftContent>(draft.content);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [chapterId, setChapterId] = useState(draft.chapterId ?? chapters[0]?.id ?? "");
  const [pending, start] = useTransition();

  const set = (c: DraftContent) => {
    setContent(c);
    setDirty(true);
  };
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string, after?: () => void) =>
    start(async () => {
      const res = await fn();
      setMessage(res.ok ? { ok: true, text: done } : { ok: false, text: res.error ?? "Something went wrong." });
      if (res.ok) after?.();
      router.refresh();
    });
  const save = () => act(() => saveDraft(courseId, draft.id, { title, content }), "Saved.", () => setDirty(false));

  const editable = draft.tool !== "ask";
  const publishable = draft.tool === "notes" || draft.tool === "flashcards";
  const toQuiz = draft.tool === "quiz" || draft.tool === "test";

  return (
    <article id="draft" className="pop-in scroll-mt-24 rounded-3xl border border-line bg-surface p-5 shadow-[0_24px_60px_-40px_rgb(26_43_74/0.45)] sm:p-7">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
            {TOOL_INFO[draft.tool].label}
            <span className={`rounded-full px-2 py-0.5 normal-case tracking-normal ${draft.status === "published" ? "bg-success/10 text-success" : "bg-line text-muted"}`}>
              {draft.status === "published" ? "Published to students" : "Draft"}
            </span>
            {author && <span className="font-normal normal-case tracking-normal">by {author}</span>}
          </p>
          {draft.notice && <p className="mb-2 rounded-xl bg-accent/25 px-3 py-2 text-sm text-ink">{draft.notice}</p>}
          {editable ? (
            <input
              aria-label="Title"
              className="w-full rounded-lg bg-transparent font-display text-2xl font-semibold focus:outline-none focus:ring-2 focus:ring-brand/40"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
            />
          ) : (
            <h2 className="font-display text-2xl font-semibold">{draft.title}</h2>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && (
            <Button type="button" onClick={save} disabled={pending || !dirty}>
              {dirty ? "Save changes" : "Saved"}
            </Button>
          )}
          {draft.tool === "slides" && content.tool === "slides" && (
            <Button type="button" variant="secondary" disabled={pending} onClick={() => start(() => downloadPptx(title, content))}>
              Download .pptx
            </Button>
          )}
          {(draft.tool === "lesson_plan" || draft.tool === "test" || draft.tool === "notes") && (
            <Button type="button" variant="secondary" onClick={() => window.print()}>
              Print
            </Button>
          )}
          {publishable &&
            (draft.status === "published" ? (
              <Button type="button" variant="secondary" disabled={pending} onClick={() => act(() => setDraftPublished(courseId, draft.id, false), "Hidden from students.")}>
                Unpublish
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                disabled={pending || dirty}
                title={dirty ? "Save your changes first" : undefined}
                onClick={() => act(() => setDraftPublished(courseId, draft.id, true), "Published. Students on this course can see it now.")}
              >
                Publish to students
              </Button>
            ))}
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (confirm("Delete this draft?")) act(() => deleteDraft(courseId, draft.id), "Deleted.", () => router.push(returnTo));
            }}
          >
            Delete
          </Button>
        </div>
      </header>

      {toQuiz && (
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl bg-brand/5 px-4 py-3 text-sm">
          {draft.assessmentId ? (
            <span>
              Saved to the quiz builder.{" "}
              <Link href={`/teach/courses/${courseId}/quizzes/${draft.assessmentId}`} className="font-semibold text-brand-strong hover:underline">
                Open it →
              </Link>
            </span>
          ) : chapters.length ? (
            <>
              <span>Save to the quiz builder, in</span>
              <select aria-label="Chapter" className={`${inputClass} !min-h-9 w-auto py-1 text-sm`} value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="secondary"
                className="!min-h-9"
                disabled={pending || dirty || !chapterId}
                title={dirty ? "Save your changes first" : undefined}
                onClick={() =>
                  start(async () => {
                    const res = await saveDraftToQuizBuilder(courseId, draft.id, chapterId);
                    if (!res.ok) return setMessage({ ok: false, text: res.error });
                    router.push(`/teach/courses/${courseId}/quizzes/${res.assessmentId}`);
                  })
                }
              >
                Save as a draft {draft.tool === "test" ? "test" : "quiz"}
              </Button>
            </>
          ) : (
            <span>Add a chapter to the course first; quizzes and tests belong to a chapter.</span>
          )}
        </div>
      )}

      {message && (
        <p role={message.ok ? "status" : "alert"} key={message.text} className={`pop-in mb-4 rounded-xl px-3.5 py-2.5 text-sm ${message.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
          {message.text}
        </p>
      )}

      <Body content={content} set={set} />

      {draft.sources.length > 0 && (
        <section className="mt-8 border-t border-line pt-5">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">Sources</h3>
          <ol className="space-y-2">
            {draft.sources.map((s, i) => (
              <li key={i} id={`src-${i}`} className="scroll-mt-24 rounded-xl px-3 py-2 text-sm transition-colors target:bg-brand/10">
                <span className="mr-2 inline-block min-w-5 rounded-md bg-brand/10 text-center text-[11px] font-semibold text-brand-strong">{i + 1}</span>
                <span className="font-medium">{s.title}</span>
                {s.chapter && <span className="text-muted"> · {s.chapter}</span>}
                <span className="text-muted"> · {s.pageLabel}</span>
                {s.scope && (
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 align-middle text-[11px] font-semibold ${s.scope === "private" ? "bg-mint/25 text-ink" : "bg-brand/10 text-brand-strong"}`}
                  >
                    {s.scope === "private" ? "My resources" : "Library"}
                  </span>
                )}
                {s.quote && <blockquote className="mt-1 border-l-2 border-line pl-3 text-muted">“{s.quote}”</blockquote>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </article>
  );
}
