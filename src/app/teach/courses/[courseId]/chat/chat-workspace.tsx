"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/app-link";
import { parseChat, TOOL_NAME, type ChatScope, type ChatTool } from "@/lib/chat/intent";
import type { Suggestion } from "@/lib/chat/suggestions";
import { clearChat, regenerateChatMessage, sendChatMessage } from "./actions";
import type { ChatDraftView, ChatMessageView } from "./data";
import { ResultCard } from "./result-card";
import { Typed } from "./typed";

/*
 * The teacher's course workspace: a chat that makes quizzes, assessments,
 * flashcards, notes, slides and lesson plans (or answers questions about the
 * material), beside a map of the course's units and lessons that shows which
 * part a request uses. Requests are read with plain rules on the server; only
 * the writing itself uses AI.
 */

type Chapter = { id: string; title: string };
type Lesson = { id: string; chapterId: string; title: string };
type Pending = { text: string; tool: ChatTool | null; scopeLabel: string; scope: ChatScope | null; regenerate: boolean };

const EXAMPLES = [
  "Create a quiz of 10 questions from Unit 2 Lesson 3",
  "Assessment of 5 questions on elasticity",
  "Prepare notes for Lesson 4",
  "What does the textbook say about price discrimination?",
];

const PHASES: Record<ChatTool, string[]> = {
  ask: ["Searching the course resources", "Writing the answer with sources"],
  quiz: ["Reading {scope}", "Checking the question bank", "Writing the questions", "Checking answers and sources"],
  test: ["Reading {scope}", "Finding past-paper questions in this format", "Writing the questions and mark scheme", "Checking marks and sources"],
  flashcards: ["Reading {scope}", "Picking the key terms", "Writing the cards"],
  notes: ["Reading {scope}", "Finding the right passages", "Writing the notes"],
  slides: ["Reading {scope}", "Planning the deck", "Writing the slides"],
  lesson_plan: ["Reading {scope}", "Setting objectives", "Timing the activities"],
};

const prefersReduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function CourseMap({
  chapters,
  lessons,
  selected,
  active,
  onPick,
}: {
  chapters: Chapter[];
  lessons: Lesson[];
  selected: ChatScope | null;
  /** The unit or lesson the current (or latest) request uses. */
  active: ChatScope | null;
  onPick: (s: ChatScope | null) => void;
}) {
  if (!chapters.length) {
    return <p className="text-sm text-muted">No units yet. Add them in Content and they appear here.</p>;
  }
  const open = selected?.chapterId ?? active?.chapterId ?? null;
  return (
    <ol className="space-y-1">
      {chapters.map((c, i) => {
        const isSel = selected?.chapterId === c.id && !selected.lessonId;
        const inUse = active?.chapterId === c.id;
        const own = lessons.filter((l) => l.chapterId === c.id);
        return (
          <li key={c.id} className="rise-in" style={{ "--i": Math.min(i + 2, 14) } as React.CSSProperties}>
            <button
              type="button"
              aria-pressed={isSel}
              onClick={() => onPick(isSel ? null : { chapterId: c.id, lessonId: null })}
              className={`chat-press flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left text-sm ${
                isSel ? "bg-brand/10 font-semibold text-ink" : "text-ink/80 hover:bg-line/50"
              }`}
            >
              <span aria-hidden className={`map-dot mt-1.5 size-2 shrink-0 rounded-full bg-brand-strong ${inUse ? "scale-100 opacity-100" : "scale-0 opacity-0"}`} />
              <span className="min-w-0">{c.title}</span>
            </button>
            {open === c.id && own.length > 0 && (
              <ol className="chat-unfold mt-0.5 mb-1 ml-4 space-y-0.5 border-l border-line pl-2">
                {own.map((l) => {
                  const lSel = selected?.lessonId === l.id;
                  const lUse = active?.lessonId === l.id;
                  return (
                    <li key={l.id}>
                      <button
                        type="button"
                        aria-pressed={lSel}
                        onClick={() => onPick(lSel ? { chapterId: c.id, lessonId: null } : { chapterId: c.id, lessonId: l.id })}
                        className={`chat-press flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] ${
                          lSel ? "bg-brand/10 font-semibold text-ink" : "text-muted hover:bg-line/50 hover:text-ink"
                        }`}
                      >
                        <span aria-hidden className={`map-dot mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-strong ${lUse ? "scale-100 opacity-100" : "scale-0 opacity-0"}`} />
                        <span className="min-w-0">{l.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function scopeName(s: ChatScope | null, chapters: Chapter[], lessons: Lesson[]): string {
  if (!s) return "";
  const ch = chapters.find((c) => c.id === s.chapterId);
  const le = lessons.find((l) => l.id === s.lessonId);
  return [ch?.title, le?.title].filter(Boolean).join(" › ");
}

function PendingCard({ pending }: { pending: Pending }) {
  const phases = (pending.tool ? PHASES[pending.tool] : ["Working on it"]).map((p) => p.replace("{scope}", pending.scopeLabel || "the course resources"));
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setPhase((p) => Math.min(p + 1, phases.length - 1)), 1800);
    return () => window.clearInterval(id);
  }, [phases.length]);
  const what = pending.tool && pending.tool !== "ask" ? `Making ${pending.regenerate ? "a new version of the " : "the "}${TOOL_NAME[pending.tool].toLowerCase()}` : "Thinking about your question";
  return (
    <div className="chat-unfold rounded-3xl border border-line bg-surface px-5 py-4" role="status" aria-live="polite">
      <p className="text-sm font-semibold">
        {what}
        {pending.scopeLabel && <span className="font-normal text-muted"> · {pending.scopeLabel}</span>}
      </p>
      <div className="chat-progress mt-3" />
      <p key={phase} className="pop-in mt-2 text-xs text-muted">
        {phases[phase]}…
      </p>
    </div>
  );
}

export function ChatWorkspace({
  courseId,
  chapters,
  lessons,
  books,
  initialMessages,
  initialSuggestions,
  batches,
  canShareAll,
  status,
  prefill,
}: {
  courseId: string;
  chapters: Chapter[];
  lessons: Lesson[];
  books: string[];
  initialMessages: ChatMessageView[];
  initialSuggestions: Suggestion[];
  batches: { id: string; name: string }[];
  canShareAll: boolean;
  /** AI requests left, or why results are being built without AI. */
  status: { tone: "ok" | "warn"; text: string; link?: { href: string; label: string } };
  prefill: { prompt: string; scope: ChatScope | null };
}) {
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  // A refresh from the server (e.g. after editing a result) brings the saved history.
  const [seen, setSeen] = useState(initialMessages);
  if (initialMessages !== seen) {
    setSeen(initialMessages);
    setMessages(initialMessages);
  }
  const [suggestions, setSuggestions] = useState(initialSuggestions);
  const [chipRound, setChipRound] = useState(0);
  const [input, setInput] = useState(prefill.prompt);
  const [selected, setSelected] = useState<ChatScope | null>(prefill.scope);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const [, start] = useTransition();
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const course = { chapters, lessons, books };
  const latest = [...messages].reverse().find((m) => m.role === "assistant" && m.scope && (m.scope.chapterId || m.scope.lessonId))?.scope ?? null;
  const active: ChatScope | null = pending?.scope ?? (latest ? { chapterId: latest.chapterId, lessonId: latest.lessonId } : null);
  const busy = pending !== null;

  // Opens at the latest message; new ones glide into view.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  useEffect(() => {
    const el = logRef.current;
    if (!el || (!pending && fresh.size === 0)) return;
    el.scrollTo({ top: el.scrollHeight, behavior: prefersReduced() ? "auto" : "smooth" });
  }, [messages.length, pending, fresh.size]);

  const add = (rows: ChatMessageView[], next: Suggestion[]) => {
    setMessages((m) => [...m, ...rows]);
    setFresh((f) => new Set([...f, ...rows.filter((r) => r.role === "assistant").map((r) => r.id)]));
    setSuggestions(next);
    setChipRound((r) => r + 1);
  };

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;
    const last = messages[messages.length - 1];
    const answering = last?.role === "assistant" && last.kind === "follow_up";
    const guess = answering ? null : parseChat(text, course, { selected });
    setError(null);
    setInput("");
    setPending({
      text,
      tool: guess?.intent.tool ?? null,
      scopeLabel: guess?.scopeLabel ?? "",
      scope: guess && (guess.intent.chapterId || guess.intent.lessonId) ? { chapterId: guess.intent.chapterId, lessonId: guess.intent.lessonId } : null,
      regenerate: false,
    });
    start(async () => {
      const res = await sendChatMessage(courseId, text, selected);
      if (res.ok) add(res.messages, res.suggestions);
      else {
        setError(res.error);
        setInput(text);
      }
      setPending(null);
    });
  };

  const regenerate = (messageId: string) => {
    if (busy) return;
    const msg = messages.find((m) => m.id === messageId);
    setError(null);
    setPending({
      text: "",
      tool: msg?.draft?.tool ?? null,
      scopeLabel: msg?.scope?.label ?? "",
      scope: msg?.scope ? { chapterId: msg.scope.chapterId, lessonId: msg.scope.lessonId } : null,
      regenerate: true,
    });
    start(async () => {
      const res = await regenerateChatMessage(courseId, messageId);
      if (res.ok) add(res.messages, res.suggestions);
      else setError(res.error);
      setPending(null);
    });
  };

  const changeDraft = (draftId: string, patch: Partial<ChatDraftView>) =>
    setMessages((list) => list.map((m) => (m.draft?.id === draftId ? { ...m, draft: { ...m.draft, ...patch } } : m)));

  const clear = () => {
    if (!confirm("Clear this chat? Results you saved stay in their sections.")) return;
    start(async () => {
      const res = await clearChat(courseId);
      if (res.ok) {
        setMessages([]);
        router.refresh();
      } else setError(res.error);
    });
  };

  const fill = (text: string) => {
    setInput(text);
    inputRef.current?.focus();
  };

  const map = <CourseMap chapters={chapters} lessons={lessons} selected={selected} active={active} onPick={setSelected} />;
  const where = scopeName(selected, chapters, lessons);

  return (
    <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
      {/* The course map: a panel beside the chat, folded away on phones. */}
      <aside className="rise-in hidden lg:block" style={{ "--i": 1 } as React.CSSProperties}>
        <div className="sticky top-24 max-h-[calc(100dvh-8rem)] overflow-y-auto rounded-3xl border border-line bg-surface p-3">
          <h2 className="px-3 pt-1 text-xs font-semibold tracking-wide text-muted uppercase">Course map</h2>
          <p className="mb-2 px-3 text-xs text-muted">Pick a unit or lesson to work in.</p>
          {map}
        </div>
      </aside>
      <details className="rise-in rounded-2xl border border-line bg-surface lg:hidden">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
          Course map{where && <span className="font-normal text-muted"> · {where}</span>}
        </summary>
        <div className="px-1 pb-3">{map}</div>
      </details>

      <section aria-label="Course assistant" className="rise-in flex h-[min(78dvh,52rem)] min-h-[28rem] flex-col overflow-hidden rounded-3xl border border-line bg-surface/70" style={{ "--i": 2 } as React.CSSProperties}>
        <header className="flex items-center justify-between gap-3 border-b border-line/70 px-5 py-3">
          <p className={`text-xs ${status.tone === "warn" ? "text-amber-800" : "text-muted"}`}>
            {status.text}{" "}
            {status.link && (
              <Link href={status.link.href} className="font-semibold underline">
                {status.link.label}
              </Link>
            )}
          </p>
          {messages.length > 0 && (
            <button type="button" onClick={clear} disabled={busy} className="chat-press shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-muted hover:bg-line/60 hover:text-ink disabled:opacity-50">
              Clear chat
            </button>
          )}
        </header>

        <div ref={logRef} role="log" aria-label="Chat history" className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {messages.length === 0 && !pending && (
            <div className="chat-unfold mx-auto max-w-lg py-8 text-center">
              <p className="font-display text-2xl font-semibold">What shall we make for this course?</p>
              <p className="mt-2 text-sm text-muted">Ask in plain words. Everything is made from this course&apos;s question bank and resources, and stays a draft until you approve it.</p>
              <ul className="mt-5 space-y-2">
                {EXAMPLES.map((e, i) => (
                  <li key={e} className="chat-chip-in" style={{ "--i": i + 2 } as React.CSSProperties}>
                    <button type="button" onClick={() => fill(e)} className="chat-press w-full rounded-2xl border border-line bg-surface px-4 py-2.5 text-left text-sm hover:border-brand-strong/40">
                      “{e}”
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {messages.map((m) =>
            m.role === "teacher" ? (
              <div key={m.id} className="flex justify-end">
                <p className="max-w-[85%] rounded-3xl rounded-br-lg bg-brand-strong px-4 py-2.5 text-[15px] whitespace-pre-line text-brand-ink">{m.text}</p>
              </div>
            ) : m.kind === "draft" && m.draft ? (
              <ResultCard
                key={m.id}
                courseId={courseId}
                message={m}
                chapters={chapters}
                batches={batches}
                canShareAll={canShareAll}
                animate={fresh.has(m.id)}
                busy={busy}
                onRegenerate={regenerate}
                onChange={changeDraft}
              />
            ) : (
              <div key={m.id} className={fresh.has(m.id) ? "chat-unfold" : undefined}>
                <p
                  className={`max-w-[85%] rounded-3xl rounded-bl-lg px-4 py-2.5 text-[15px] ${
                    m.kind === "error" ? "bg-danger/10 text-danger" : m.kind === "notice" ? "bg-accent/30" : "border border-line bg-surface"
                  }`}
                >
                  <Typed text={m.text} animate={fresh.has(m.id)} />
                </p>
                {m.canRegenerate && m.kind !== "error" && (
                  <button type="button" disabled={busy} onClick={() => regenerate(m.id)} className="chat-press mt-1 ml-2 text-xs font-semibold text-muted hover:text-ink disabled:opacity-50">
                    Try again
                  </button>
                )}
              </div>
            ),
          )}

          {pending && (
            <>
              {pending.text && (
                <div className="chat-send flex justify-end">
                  <p className="max-w-[85%] rounded-3xl rounded-br-lg bg-brand-strong px-4 py-2.5 text-[15px] whitespace-pre-line text-brand-ink">{pending.text}</p>
                </div>
              )}
              <PendingCard pending={pending} />
            </>
          )}
        </div>

        <form
          className="border-t border-line/70 bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          {error && (
            <p role="alert" className="pop-in mb-2 text-sm text-danger">
              {error}
            </p>
          )}
          {where && (
            <p className="mb-2 flex items-center gap-2 text-xs text-muted">
              Working in <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand-strong">{where}</span>
              <button type="button" onClick={() => setSelected(null)} className="chat-press rounded-full px-1.5 font-semibold hover:bg-line/60 hover:text-ink" aria-label="Stop using this unit or lesson">
                ×
              </button>
            </p>
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-line bg-bg/60 p-1.5 transition-[border-color,box-shadow] duration-[var(--dur-micro)] focus-within:border-brand-strong/50 focus-within:shadow-[0_0_0_4px_rgb(26_95_214/0.12)]">
            <label htmlFor="chat-input" className="sr-only">
              Ask for a quiz, assessment, flashcards, notes, slides, a lesson plan, or ask a question
            </label>
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={1000}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send(input);
                }
              }}
              placeholder={messages[messages.length - 1]?.kind === "follow_up" ? "Your answer…" : "e.g. A quiz of 10 questions on this unit"}
              className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] [field-sizing:content] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="chat-press grid size-11 shrink-0 place-items-center rounded-xl bg-brand-strong text-brand-ink hover:brightness-110 disabled:opacity-40"
            >
              <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="currentColor">
                <path d="M3.4 3.1a.8.8 0 0 1 .9-.1l13 6.3a.8.8 0 0 1 0 1.4l-13 6.3a.8.8 0 0 1-1.1-.9L4.6 11H10a1 1 0 1 0 0-2H4.6L3.2 4a.8.8 0 0 1 .2-.9Z" />
              </svg>
            </button>
          </div>
          {suggestions.length > 0 && (
            <ul key={chipRound} className="-mx-1 mt-2.5 flex gap-2 overflow-x-auto px-1 pb-1" aria-label="Suggestions">
              {suggestions.map((s, i) => (
                <li key={s.text} className="chat-chip-in shrink-0" style={{ "--i": i } as React.CSSProperties}>
                  <button
                    type="button"
                    onClick={() => fill(s.text)}
                    className="chat-press rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-ink/80 hover:border-brand-strong/40 hover:text-ink"
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </form>
      </section>
    </div>
  );
}
