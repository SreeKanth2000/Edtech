"use client";

import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, inputClass } from "@/components/ui";
import type { AiDifficulty, AiTool } from "@/lib/ai-course";
import { runAssistant, type NotCovered } from "./actions";
import { NotCoveredCard } from "./not-covered";
import { TOOL_INFO, TOOL_ORDER } from "./tools";

export function AssistantForm({
  courseId,
  chapters,
  lessons = [],
  books = [],
  subject,
  levels,
  papers,
  aiReady,
  hasResources,
  left,
  tools = TOOL_ORDER,
  returnTo,
  compact = false,
  initialChapterId = "",
}: {
  courseId: string;
  chapters: { id: string; title: string }[];
  /** Lessons of the course's chapters, to narrow further. */
  lessons?: { id: string; chapterId: string; title: string }[];
  /** Textbooks the AI can use in this course (library books and the teacher's own). */
  books?: string[];
  /** The course's subject, shown for context (one course is one subject). */
  subject?: string;
  levels: string[];
  papers: { name: string; format: string }[];
  aiReady: boolean;
  hasResources: boolean;
  left: number;
  /** The tools this section offers (one hides the tabs). */
  tools?: AiTool[];
  /** Where the new draft opens: ?draft=<id> (or ?ask=<id> for Ask) is added. */
  returnTo: string;
  /** Single column, for the Ask side panel. */
  compact?: boolean;
  /** Pre-selects a chapter, e.g. from a unit's "Generate assessment". */
  initialChapterId?: string;
}) {
  const router = useRouter();
  const [tool, setTool] = useState<AiTool>(tools[0] ?? "ask");
  const [question, setQuestion] = useState("");
  const [chapterId, setChapterId] = useState(chapters.some((c) => c.id === initialChapterId) ? initialChapterId : "");
  const [lessonId, setLessonId] = useState("");
  const [bookTitle, setBookTitle] = useState("");
  const [totalMarks, setTotalMarks] = useState("");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<AiDifficulty>("mixed");
  const [counts, setCounts] = useState<Partial<Record<AiTool, number>>>({});
  const [optionCount, setOptionCount] = useState(4);
  const [level, setLevel] = useState(levels[0] ?? "");
  const [minutes, setMinutes] = useState(60);
  const [paperIndex, setPaperIndex] = useState(papers.length ? 0 : -1);
  const [error, setError] = useState("");
  const [miss, setMiss] = useState<NotCovered | null>(null);
  const [pending, start] = useTransition();

  // Sliding highlight under the active tab.
  const tabs = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = tabs.current?.querySelector<HTMLElement>(`[data-tool="${tool}"]`);
    if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
  }, [tool]);

  const info = TOOL_INFO[tool];
  const chapterLessons = lessons.filter((l) => l.chapterId === chapterId);
  const count = counts[tool] ?? info.count?.value ?? 1;
  const disabled = !aiReady || !hasResources || left === 0 || pending;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    start(async () => {
      setMiss(null);
      const res = await runAssistant(courseId, {
        tool,
        question,
        chapterId: chapterId || null,
        lessonId: lessonId || null,
        bookTitle: bookTitle || null,
        totalMarks: tool === "test" && totalMarks ? Number(totalMarks) : null,
        topic,
        difficulty,
        count,
        level,
        minutes,
        paperIndex: paperIndex >= 0 ? paperIndex : null,
        optionCount: tool === "quiz" ? optionCount : null,
      });
      if (!res.ok) {
        if (res.notCovered) {
          setError("");
          return setMiss(res.notCovered);
        }
        return setError(res.error);
      }
      if (tool === "ask") setQuestion("");
      const sep = returnTo.includes("?") ? "&" : "?";
      router.push(`${returnTo}${sep}${tool === "ask" ? "ask" : "draft"}=${res.draftId}${tool === "ask" ? "" : "#draft"}`, { scroll: false });
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <div ref={tabs} role="tablist" aria-label="Assistant tools" hidden={tools.length < 2} className="relative -mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {pill && (
          <span
            aria-hidden
            className="absolute top-0 left-0 h-10 rounded-xl bg-brand-strong shadow-[0_6px_16px_-8px_rgb(26_95_214/0.7)] transition-[translate,width] duration-[var(--dur-panel)] ease-pop"
            style={{ translate: `${pill.x}px 0`, width: pill.w }}
          />
        )}
        {tools.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            data-tool={k}
            aria-selected={tool === k}
            onClick={() => {
              setTool(k);
              setError("");
            }}
            className={`relative z-10 h-10 shrink-0 rounded-xl px-4 text-sm font-semibold transition-colors duration-[var(--dur-ui)] ${
              tool === k ? "text-brand-ink" : "text-muted hover:text-ink"
            }`}
          >
            {TOOL_INFO[k].label}
          </button>
        ))}
      </div>

      <p key={tool} className="pop-in text-sm text-muted">{info.blurb}</p>

      <div key={`f-${tool}`} className={`rise-in grid gap-4 ${compact ? "" : "sm:grid-cols-2 lg:grid-cols-4"}`}>
        {tool === "ask" ? (
          <div className={compact ? "" : "sm:col-span-2 lg:col-span-3"}>
            <Field label="Your question">
              <textarea
                className={`${inputClass} min-h-24 py-2.5`}
                name="question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={1000}
                placeholder="e.g. How does the textbook explain price elasticity of demand?"
                required
              />
            </Field>
          </div>
        ) : (
          <div className="sm:col-span-2">
            <Field label="Topic" hint="Leave blank to use the chapter (or the whole course).">
              <input className={inputClass} name="topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} placeholder="e.g. Market failure and externalities" />
            </Field>
          </div>
        )}
        {subject && (
          <Field label="Subject">
            <p className={`${inputClass} flex items-center bg-line/30 text-muted`}>{subject}</p>
          </Field>
        )}
        {books.length > 0 && (
          <Field label="Textbook">
            <select className={inputClass} name="book" value={bookTitle} onChange={(e) => setBookTitle(e.target.value)}>
              <option value="">All course resources</option>
              {books.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Chapter">
          <select
            className={inputClass}
            name="chapter"
            value={chapterId}
            onChange={(e) => {
              setChapterId(e.target.value);
              setLessonId("");
            }}
          >
            <option value="">Whole course</option>
            {chapters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </Field>
        {chapterLessons.length > 0 && (
          <Field label="Lesson">
            <select className={inputClass} name="lesson" value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
              <option value="">Whole chapter</option>
              {chapterLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </select>
          </Field>
        )}
        {levels.length > 1 && (
          <Field label="Level">
            <select className={inputClass} name="level" value={level} onChange={(e) => setLevel(e.target.value)}>
              {levels.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </Field>
        )}
        {info.difficulty && (
          <Field label="Difficulty">
            <select className={inputClass} name="difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as AiDifficulty)}>
              <option value="mixed">Mixed</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </Field>
        )}
        {info.count && (
          <Field label={info.count.label}>
            <input
              className={inputClass}
              type="number"
              name="count"
              min={info.count.min}
              max={info.count.max}
              value={count}
              onChange={(e) => setCounts((c) => ({ ...c, [tool]: Number(e.target.value) }))}
            />
          </Field>
        )}
        {tool === "quiz" && (
          <Field label="Options per question">
            <select className={inputClass} name="optionCount" value={optionCount} onChange={(e) => setOptionCount(Number(e.target.value))}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} options ({["A", "B", "C", "D", "E", "F"].slice(0, n).join(", ")})
                </option>
              ))}
            </select>
          </Field>
        )}
        {tool === "lesson_plan" && (
          <Field label="Lesson length (minutes)">
            <input className={inputClass} type="number" name="minutes" min={20} max={180} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          </Field>
        )}
        {tool === "test" && (
          <Field label="Total marks" hint="Optional.">
            <input className={inputClass} type="number" name="totalMarks" min={5} max={200} value={totalMarks} onChange={(e) => setTotalMarks(e.target.value)} placeholder="e.g. 40" />
          </Field>
        )}
        {tool === "test" && papers.length > 0 && (
          <div className="sm:col-span-2">
            <Field label="Model it on" hint="From the course's syllabus.">
              <select className={inputClass} name="paper" value={paperIndex} onChange={(e) => setPaperIndex(Number(e.target.value))}>
                {papers.map((p, i) => (
                  <option key={p.name} value={i}>
                    {p.name}: {p.format}
                  </option>
                ))}
                <option value={-1}>No particular paper</option>
              </select>
            </Field>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={disabled}>
          {pending ? (
            <>
              <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
              {tool === "ask" ? "Searching the resources…" : "Writing from your resources…"}
            </>
          ) : tool === "ask" ? (
            "Ask"
          ) : (
            `Create ${info.label.toLowerCase()}`
          )}
        </Button>
        <span className="text-xs text-muted">Everything is saved as a draft for you to check first.</span>
      </div>
      {error && (
        <p role="alert" className="pop-in rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
          {error}
        </p>
      )}
      {miss && !pending && (
        <NotCoveredCard
          key={`${miss.query}|${miss.chapter}`}
          courseId={courseId}
          miss={miss}
          onWholeCourse={() => {
            setChapterId("");
            setMiss(null);
          }}
        />
      )}
    </form>
  );
}
