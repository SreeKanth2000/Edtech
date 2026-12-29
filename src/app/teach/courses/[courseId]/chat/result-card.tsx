"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/app-link";
import { Button } from "@/components/ui";
import type { DraftContent } from "@/lib/ai-course";
import { sourceLine } from "@/lib/resources/source-view";
import { DraftEditor } from "../assistant/draft-editor";
import { sectionPath } from "../assistant/tools";
import { TOOL_NAME } from "@/lib/chat/intent";
import { approveChatDraft, keepChatDraft, shareChatDraft } from "./actions";
import { PublishPanel } from "@/components/publish-panel";
import { flashcardQuestions, missionBlocker, missionGameOptions } from "@/lib/arena/mission-games";
import type { ChatDraftView, ChatMessageView } from "./data";
import { Typed } from "./typed";
import { RichText, tableText } from "@/components/rich-text";

/*
 * A result in the course chat: a preview of what was made (quiz questions,
 * flashcards that flip, notes, slides, a lesson plan or an answer) with the
 * actions to check it, keep it and give it to students.
 */

type Batch = { id: string; name: string };

const STATUS: Record<ChatDraftView["status"], { label: string; tone: string }> = {
  chat: { label: "Not saved yet", tone: "bg-line text-muted" },
  draft: { label: "Draft", tone: "bg-brand/10 text-brand-strong" },
  approved: { label: "Approved", tone: "bg-success/10 text-success" },
  published: { label: "Shared", tone: "bg-success/15 text-success" },
};

const SHAREABLE = new Set(["notes", "flashcards", "quiz", "test"]);
const LETTERS = "ABCDEF";

/** "[1] [3]": which sources an item came from (titles listed under the card). */
function Refs({ refs }: { refs: number[] }) {
  if (!refs.length) return null;
  return (
    <span className="ml-1 inline-flex gap-1 align-middle">
      {refs.map((r) => (
        <span key={r} className="rounded-md bg-brand/10 px-1.5 text-[11px] font-semibold text-brand-strong" title={`Source ${r + 1}`}>
          {r + 1}
        </span>
      ))}
    </span>
  );
}

/** Long lists show a few items first. */
function useMore(total: number, first: number) {
  const [all, setAll] = useState(total <= first + 1);
  return { shown: all ? total : first, all, more: () => setAll(true), hidden: total - first };
}

function MoreButton({ hidden, onClick, noun }: { hidden: number; onClick: () => void; noun: string }) {
  return (
    <button type="button" onClick={onClick} className="chat-press mt-3 rounded-full border border-line px-3 py-1 text-xs font-semibold text-muted hover:border-brand-strong/40 hover:text-ink">
      Show {hidden} more {noun}
      {hidden === 1 ? "" : "s"}
    </button>
  );
}

function FlipCard({ front, back, refs, i }: { front: string; back: string; refs: number[]; i: number }) {
  const [flipped, setFlipped] = useState(false);
  return (
    <button
      type="button"
      data-flipped={flipped}
      aria-pressed={flipped}
      aria-label={flipped ? `Card ${i + 1}, answer: ${back}` : `Card ${i + 1}: ${front}. Show the answer`}
      onClick={() => setFlipped((f) => !f)}
      className="flip chat-unfold block w-full text-left"
      style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
    >
      <span className="flip-inner">
        <span className="flip-front flex min-h-28 flex-col justify-between rounded-2xl border border-line bg-surface p-4 shadow-[0_10px_24px_-18px_rgb(26_43_74/0.5)]">
          <span className="text-sm font-semibold">{front}</span>
          <span className="mt-3 text-[11px] font-semibold tracking-wide text-muted uppercase">Show answer</span>
        </span>
        <span className="flip-back flex min-h-28 flex-col justify-between rounded-2xl border border-brand-strong/30 bg-brand/5 p-4">
          <span className="text-sm">
            {back}
            <Refs refs={refs} />
          </span>
          <span className="mt-3 text-[11px] font-semibold tracking-wide text-brand-strong uppercase">Answer</span>
        </span>
      </span>
    </button>
  );
}

/** The preview of each kind of result. */
function Preview({ content, animate }: { content: DraftContent; animate: boolean }) {
  const count =
    content.tool === "quiz" || content.tool === "test"
      ? content.questions.length
      : content.tool === "flashcards"
        ? content.cards.length
        : content.tool === "notes"
          ? content.sections.length
          : content.tool === "slides"
            ? content.slides.length
            : 0;
  const first = content.tool === "flashcards" ? 6 : content.tool === "slides" ? 99 : 3;
  const m = useMore(count, first);

  switch (content.tool) {
    case "ask":
      return (
        <div className="space-y-2 text-[15px] leading-relaxed">
          {content.answer.length ? (
            content.answer.map((a, i) => (
              <p key={i}>
                <Typed text={a.text} animate={animate} delayWords={i * 40} />
                <Refs refs={a.sources} />
              </p>
            ))
          ) : (
            <p className="text-muted">{content.note || "The course resources don't cover this."}</p>
          )}
        </div>
      );
    case "quiz":
      return (
        <div>
          <ol className="space-y-3">
            {content.questions.slice(0, m.shown).map((q, i) => (
              <li key={i} className="chat-unfold rounded-2xl border border-line bg-surface p-4" style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
                <p className="font-semibold">
                  <span className="mr-1.5 text-muted">{i + 1}.</span>
                  {q.prompt}
                  <Refs refs={q.sources} />
                </p>
                <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                  {q.options.map((o, k) => (
                    <li key={k} className={`rounded-xl px-3 py-1.5 text-sm ${k === q.correct ? "bg-success/10 font-semibold text-success" : "bg-line/50"}`}>
                      <span className="mr-1.5 font-semibold">{LETTERS[k]}</span>
                      {o}
                    </li>
                  ))}
                </ul>
                {q.explanation && <p className="mt-2 text-sm text-muted">{q.explanation}</p>}
              </li>
            ))}
          </ol>
          {!m.all && <MoreButton hidden={m.hidden} onClick={m.more} noun="question" />}
        </div>
      );
    case "test":
      return (
        <div>
          <p className="mb-3 text-sm text-muted">
            {[content.paper.name, content.paper.duration, `${content.paper.totalMarks} marks`].filter(Boolean).join(" · ")}
          </p>
          <ol className="space-y-3">
            {content.questions.slice(0, m.shown).map((q, i) => (
              <li key={i} className="chat-unfold rounded-2xl border border-line bg-surface p-4" style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
                {(q.context || q.table) && (
                  <div className="mb-3 space-y-2 rounded-xl bg-line/30 p-3 text-sm">
                    {q.context && <p className="whitespace-pre-line">{q.context}</p>}
                    {q.table && <RichText text={tableText(q.table)} />}
                  </div>
                )}
                <p className="flex items-start justify-between gap-3 font-semibold">
                  <span>
                    <span className="mr-1.5 text-muted">{q.number || i + 1}</span>
                    {q.prompt}
                    <Refs refs={q.sources} />
                  </span>
                  <span className="shrink-0 rounded-full bg-line px-2 py-0.5 text-xs">
                    {q.marks} mark{q.marks === 1 ? "" : "s"}
                  </span>
                </p>
                {q.options.length > 0 && (
                  <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    {q.options.map((o, k) => (
                      <li key={k} className={`rounded-xl px-3 py-1.5 text-sm ${k === q.correct ? "bg-success/10 font-semibold text-success" : "bg-line/50"}`}>
                        <span className="mr-1.5 font-semibold">{LETTERS[k]}</span>
                        {o}
                      </li>
                    ))}
                  </ul>
                )}
                {q.markScheme && (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer font-semibold text-success">Mark scheme (teachers only)</summary>
                    <p className="mt-1 whitespace-pre-line text-muted">{q.markScheme}</p>
                  </details>
                )}
              </li>
            ))}
          </ol>
          {!m.all && <MoreButton hidden={m.hidden} onClick={m.more} noun="question" />}
        </div>
      );
    case "flashcards":
      return (
        <div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {content.cards.slice(0, m.shown).map((c, i) => (
              <FlipCard key={i} i={i} front={c.front} back={c.back} refs={c.sources} />
            ))}
          </div>
          {!m.all && <MoreButton hidden={m.hidden} onClick={m.more} noun="card" />}
        </div>
      );
    case "notes":
      return (
        <div>
          <div className="space-y-4">
            {content.sections.slice(0, m.shown).map((s, i) => (
              <section key={i} className="chat-unfold" style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
                <h4 className="font-display text-lg font-semibold">{s.heading}</h4>
                <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed">
                  {s.body}
                  <Refs refs={s.sources} />
                </p>
              </section>
            ))}
          </div>
          {!m.all && <MoreButton hidden={m.hidden} onClick={m.more} noun="section" />}
        </div>
      );
    case "slides":
      return (
        <ol className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2" aria-label="Slides">
          {content.slides.map((s, i) => (
            <li
              key={i}
              className="chat-unfold aspect-[16/10] w-64 shrink-0 snap-start overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-[0_10px_24px_-18px_rgb(26_43_74/0.5)] sm:w-72"
              style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
            >
              <p className="text-[11px] font-semibold text-muted">Slide {i + 1}</p>
              <p className="mt-1 line-clamp-2 font-display font-semibold">{s.title}</p>
              <ul className="mt-2 space-y-1 text-xs text-muted">
                {s.bullets.slice(0, 4).map((b, k) => (
                  <li key={k} className="line-clamp-2 before:mr-1.5 before:content-['•']">
                    {b}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      );
    case "lesson_plan":
      return (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="space-y-4">
            <div>
              <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">Objectives</h4>
              <ul className="mt-1.5 space-y-1 text-sm">
                {content.objectives.map((o, i) => (
                  <li key={i} className="before:mr-1.5 before:text-brand-strong before:content-['✓']">
                    {o.text}
                    <Refs refs={o.sources} />
                  </li>
                ))}
              </ul>
            </div>
            {content.homework.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold tracking-wide text-muted uppercase">Homework</h4>
                <ul className="mt-1.5 space-y-1 text-sm">
                  {content.homework.map((h, i) => (
                    <li key={i}>
                      {h.text}
                      <Refs refs={h.sources} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <ol className="relative space-y-2 border-l border-line pl-4">
            {content.activities.map((a, i) => (
              <li key={i} className="chat-unfold relative" style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
                <span aria-hidden className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-surface bg-brand-strong" />
                <p className="text-sm font-semibold">
                  {a.title} <span className="font-normal text-muted">· {a.minutes} min</span>
                </p>
                <p className="text-sm text-muted">
                  {a.description}
                  <Refs refs={a.sources} />
                </p>
              </li>
            ))}
          </ol>
        </div>
      );
  }
}

export function ResultCard({
  courseId,
  message,
  chapters,
  batches,
  animate,
  busy,
  onRegenerate,
  onChange,
}: {
  courseId: string;
  message: ChatMessageView;
  chapters: { id: string; title: string }[];
  batches: Batch[];
  /** A new result (not one loaded with the page): its text types in. */
  animate: boolean;
  /** Another request is running. */
  busy: boolean;
  onRegenerate: (messageId: string) => void;
  onChange: (draftId: string, patch: Partial<ChatDraftView>) => void;
}) {
  const draft = message.draft!;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string; href?: string } | null>(null);

  const isAsk = draft.tool === "ask";
  const toQuiz = draft.tool === "quiz" || draft.tool === "test";
  // What "Post as game" would play: the questions (or flashcards as term-matching questions).
  const c = draft.content;
  const gameQuestions =
    c.tool === "quiz"
      ? c.questions.map((q) => ({ type: "mcq", prompt: q.prompt, options: q.options }))
      : c.tool === "test"
        ? c.questions.map((q) => ({ type: q.type === "mcq" && q.correct !== null ? "mcq" : "short_answer", prompt: q.prompt, options: q.options }))
        : c.tool === "flashcards"
          ? flashcardQuestions(c.cards, () => 0.5).map((q) => ({ type: "mcq", prompt: q.prompt, options: q.options }))
          : null;
  const shareable = SHAREABLE.has(draft.tool) && batches.length > 0;
  const full = `${sectionPath(courseId, draft.tool)}?draft=${draft.id}#draft`;
  const quizHref = (id: string) => `/teach/courses/${courseId}/tests/${id}`;
  const status = STATUS[draft.status];
  const names = (ids: string[]) =>
    ids.length === 0 ? "no batch" : ids.length === batches.length && batches.length > 1 ? "all your batches" : ids.map((id) => batches.find((b) => b.id === id)?.name ?? "a batch").join(", ");
  const sharedWith = draft.status === "published" ? names(draft.batchIds) : null;

  const run = <T extends object>(fn: () => Promise<({ ok: true } & T) | { ok: false; error: string }>, done: (res: T) => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) done(res);
      else setNote({ ok: false, text: res.error });
    });

  const keep = () =>
    run(
      () => keepChatDraft(courseId, draft.id),
      (res) => {
        onChange(draft.id, { status: res.status as ChatDraftView["status"] });
        setNote({ ok: true, text: `Saved as a draft in ${sectionName(draft.tool)}.`, href: full });
      },
    );
  const approve = () =>
    run(
      () => approveChatDraft(courseId, draft.id),
      (res) => {
        onChange(draft.id, { status: res.status as ChatDraftView["status"], assessmentId: res.assessmentId ?? draft.assessmentId });
        setNote(
          res.assessmentId
            ? { ok: true, text: "Approved and saved to Tests/Assessments (not published yet).", href: quizHref(res.assessmentId) }
            : { ok: true, text: "Approved. It's in its section, ready to share." },
        );
      },
    );
  const onShared = (v: { batchIds: string[] }, assessmentId?: string) => {
    onChange(draft.id, { status: "published", batchIds: v.batchIds, assessmentId: assessmentId ?? draft.assessmentId });
    setSharing(false);
    setNote(
      toQuiz && assessmentId
        ? { ok: true, text: `Published to ${names(v.batchIds)}. Students take it in Assignments.`, href: quizHref(assessmentId) }
        : { ok: true, text: `Shared with ${names(v.batchIds)}. Students see it on their course page.` },
    );
  };
  const openFull = () => {
    if (draft.status !== "chat") return router.push(full);
    run(
      () => keepChatDraft(courseId, draft.id),
      () => router.push(full),
    );
  };

  return (
    <article className="chat-unfold overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_24px_60px_-44px_rgb(26_43_74/0.55)]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line/70 bg-bg/60 px-5 py-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-wide text-muted uppercase">
            {TOOL_NAME[draft.tool]}
            {message.scope?.label && <span className="font-normal tracking-normal normal-case">· {message.scope.label}</span>}
            {!isAsk && <span className={`rounded-full px-2 py-0.5 tracking-normal normal-case ${status.tone}`}>{sharedWith ? `Shared with ${sharedWith}` : status.label}</span>}
          </p>
          <h3 className="mt-1 font-display text-xl font-semibold text-balance">{isAsk && draft.content.tool === "ask" ? draft.content.question : draft.title}</h3>
        </div>
      </header>

      <div className="px-5 py-4">
        {message.text && <p className="mb-3 rounded-xl bg-accent/25 px-3 py-2 text-sm">{message.text}</p>}
        {editing ? (
          <DraftEditor
            courseId={courseId}
            draft={{ ...draft, createdBy: null, notice: null }}
            chapters={chapters}
            author={null}
            returnTo={`/teach/courses/${courseId}`}
          />
        ) : (
          <Preview content={draft.content} animate={animate} />
        )}

        {draft.sources.length > 0 && !editing && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-semibold text-muted hover:text-ink">
              Sources ({draft.sources.length})
            </summary>
            <ol className="mt-2 space-y-1 text-muted">
              {draft.sources.map((s, i) => (
                <li key={i}>
                  <span className="mr-1.5 rounded-md bg-brand/10 px-1.5 text-[11px] font-semibold text-brand-strong">{i + 1}</span>
                  {sourceLine(s)}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>

      {sharing && (
        <div className="chat-unfold border-t border-line/70 bg-brand/5 px-5 py-4">
          <PublishPanel
            batches={batches}
            withTimes={toQuiz}
            gameOptions={gameQuestions ? missionGameOptions(gameQuestions) : undefined}
            gameBlocker={gameQuestions ? missionBlocker(gameQuestions) : null}
            quizLabel={draft.tool === "flashcards" ? "Flashcards" : draft.tool === "test" ? "Test" : "Quiz"}
            totalQuestions={draft.content.tool === "quiz" || draft.content.tool === "test" ? draft.content.questions.length : 0}
            initial={{ batchIds: draft.batchIds }}
            submitLabel={toQuiz ? "Publish" : "Share"}
            onSubmit={async (v) => {
              const res = await shareChatDraft(courseId, draft.id, v);
              if (res.ok) onShared(v, res.assessmentId);
              return res.ok ? { ok: true } : res;
            }}
            onCancel={() => setSharing(false)}
          />
        </div>
      )}

      <footer className="flex flex-wrap items-center gap-2 border-t border-line/70 px-5 py-3">
        {!isAsk && (
          <Button type="button" variant="secondary" className="chat-press" onClick={() => setEditing((e) => !e)} aria-pressed={editing}>
            {editing ? "Done editing" : "Edit"}
          </Button>
        )}
        {message.canRegenerate && (
          <Button type="button" variant="secondary" className="chat-press" disabled={busy || pending} onClick={() => onRegenerate(message.id)}>
            Regenerate
          </Button>
        )}
        {!isAsk && draft.status === "chat" && (
          <Button type="button" variant="secondary" className="chat-press" disabled={pending} onClick={keep}>
            Save as draft
          </Button>
        )}
        {!isAsk && (draft.status === "chat" || draft.status === "draft") && (
          <Button type="button" className="chat-press" disabled={pending} onClick={approve}>
            Approve
          </Button>
        )}
        {shareable && (
          <Button type="button" variant="secondary" className="chat-press" disabled={pending} onClick={() => setSharing((s) => !s)} aria-expanded={sharing}>
            {draft.status === "published" ? "Share again" : "Share with batch"}
          </Button>
        )}
        {!isAsk && (
          <Button type="button" variant="ghost" className="chat-press ml-auto" disabled={pending} onClick={openFull}>
            Open in full editor <span aria-hidden>→</span>
          </Button>
        )}
        {toQuiz && draft.assessmentId && (
          <Link href={quizHref(draft.assessmentId)} className="text-sm font-semibold text-brand-strong hover:underline">
            Tests/Assessments →
          </Link>
        )}
      </footer>

      {note && (
        <p role="status" className={`pop-in border-t border-line/70 px-5 py-2.5 text-sm ${note.ok ? "text-success" : "text-danger"}`}>
          {note.text}{" "}
          {note.href && (
            <Link href={note.href} className="font-semibold underline">
              Open
            </Link>
          )}
        </p>
      )}
    </article>
  );
}

function sectionName(tool: ChatDraftView["tool"]): string {
  return { quiz: "Tests/Assessments", test: "Tests/Assessments", slides: "Slides", flashcards: "Flashcards", notes: "Notes", lesson_plan: "Lesson planner", ask: "the chat" }[tool];
}
