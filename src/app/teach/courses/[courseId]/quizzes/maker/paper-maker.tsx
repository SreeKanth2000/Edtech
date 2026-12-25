"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "@/components/app-link";
import { Button } from "@/components/ui";
import { ASSESSMENT_KINDS, ASSESSMENT_KIND_LABEL, type AssessmentKind } from "@/lib/assessment-kinds";
import { checkPaper, type Finding } from "@/lib/bank/checks";
import { docxFileName, paperDocx } from "@/lib/bank/docx";
import { describeRequest, EXAMPLES, NOT_AI_NOTE, parseRequest, type QuestionKind } from "@/lib/bank/intent";
import type { BankItem } from "@/lib/bank/select";
import { checkCopiedWording, findQuestions, savePaper, swapQuestion, type FindInput } from "./actions";

export type MakerSetup = {
  courseId: string;
  courseTitle: string;
  context: string;
  programme: string | null;
  subject: string | null;
  programmes: Record<string, string>;
  subjects: Record<string, string>;
  levels: { key: string; label: string; papers: { name: string; format: string; duration: string; marks: number | null }[] }[];
  initialLevel: string | null;
  topics: string[];
  chapters: { id: string; title: string }[];
  batches: { id: string; name: string }[];
  bank: { total: number; answered: number };
};

type Item = BankItem & { edited?: boolean };
type Line = { who: "you" | "bank"; text: string; examples?: boolean };

const TYPE_LABEL: Record<BankItem["type"], string> = { mcq: "MCQ", short: "Short answer", long: "Extended answer", data_response: "Data response" };
const LETTERS = ["A", "B", "C", "D", "E", "F"];
const inputCls = "w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm focus:border-brand-strong/50 focus:outline-none focus:ring-2 focus:ring-brand/20";

export function PaperMaker({ setup }: { setup: MakerSetup }) {
  const storeKey = `paper-maker:${setup.courseId}`;
  const [items, setItems] = useState<Item[]>([]);
  const [log, setLog] = useState<Line[]>([]);
  const [request, setRequest] = useState("");
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [lastFind, setLastFind] = useState<FindInput | null>(null);
  const [copyFindings, setCopyFindings] = useState<Finding[] | null>(null);

  // Filters
  const [level, setLevel] = useState(setup.initialLevel ?? "");
  const [paper, setPaper] = useState("");
  const [topics, setTopics] = useState<string[]>([]);
  const [kind, setKind] = useState<QuestionKind>("any");
  const [by, setBy] = useState<"count" | "marks">("count");
  const [amount, setAmount] = useState(10);

  // Save + export
  const [title, setTitle] = useState("");
  const [saveKind, setSaveKind] = useState<AssessmentKind>("quiz");
  const [chapterId, setChapterId] = useState(setup.chapters[0]?.id ?? "");
  const [batchId, setBatchId] = useState(setup.batches.length === 1 ? setup.batches[0].id : "");
  const [saved, setSaved] = useState<{ id: string; published: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [showRefs, setShowRefs] = useState(true);
  const [withAnswers, setWithAnswers] = useState(true);
  const logEnd = useRef<HTMLDivElement>(null);

  // Keep the paper if the page reloads.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(storeKey);
      if (raw) {
        const s = JSON.parse(raw) as { items: Item[]; title: string; lastFind: FindInput | null };
        setItems(s.items ?? []);
        setTitle(s.title ?? "");
        setLastFind(s.lastFind ?? null);
      }
    } catch {}
  }, [storeKey]);
  useEffect(() => {
    try {
      sessionStorage.setItem(storeKey, JSON.stringify({ items, title, lastFind }));
    } catch {}
  }, [items, title, lastFind, storeKey]);
  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [log]);

  const levelInfo = setup.levels.find((l) => l.key === level) ?? (setup.levels.length === 1 ? setup.levels[0] : null);
  const format = levelInfo?.papers.find((p) => p.name === (lastFind?.paper ?? paper)) ?? null;
  const total = items.reduce((s, q) => s + q.marks, 0);
  const findings = useMemo(
    () =>
      checkPaper(
        items.map((q) => ({ ...q })),
        { format, saveAs: saveKind },
      ),
    [items, format, saveKind],
  );
  const say = (...lines: Line[]) => setLog((l) => [...l, ...lines].slice(-30));
  const changed = () => {
    setSaved(null);
    setCopyFindings(null);
  };

  const defaultTitle = (topic: string | null, k: AssessmentKind) =>
    [setup.programme, setup.subject].filter(Boolean).join(" ") + (topic ? ` – ${topic[0].toUpperCase()}${topic.slice(1)}` : "") + ` ${ASSESSMENT_KIND_LABEL[k].toLowerCase()}`;

  function find(input: FindInput, add: boolean, saveAs: AssessmentKind | null, heard: string | null) {
    setError(null);
    start(async () => {
      const r = await findQuestions(setup.courseId, input, add ? items.map((q) => q.id) : []);
      if (!r.ok) {
        say({ who: "bank", text: r.error });
        return;
      }
      setLastFind(input);
      changed();
      const k = saveAs ?? saveKind;
      if (saveAs) setSaveKind(saveAs);
      if (!add || !title) setTitle(defaultTitle(input.topic ?? (input.topics?.length === 1 ? input.topics[0] : null), k));
      setItems((cur) => (add ? [...cur, ...r.items] : r.items));
      const marks = r.items.reduce((s, q) => s + q.marks, 0);
      if (r.items.length === 0) {
        say({
          who: "bank",
          text: `No questions in the bank match${heard ? ` "${heard}"` : ""}. Try a broader topic, another paper, or ask an admin to add past papers and click Update question bank.`,
        });
      } else {
        const short = (input.count && r.items.length < input.count) || (input.totalMarks && marks < input.totalMarks);
        say({
          who: "bank",
          text: `${add ? "Added" : "Found"} ${r.items.length} question${r.items.length === 1 ? "" : "s"} (${marks} marks)${short ? `: that's all the bank has for this (${r.available} matched)` : ""}.`,
        });
      }
    });
  }

  function swap(index: number) {
    const q = items[index];
    if (!q) return say({ who: "bank", text: `There's no question ${index + 1}. The paper has ${items.length}.` });
    setBusyId(q.id);
    start(async () => {
      const base: FindInput = lastFind ?? { subjectId: null, programmeId: null, boardId: null, level: level || null, paper: null, topic: null, kind: "any", count: null, totalMarks: null, marksEach: null };
      const r = await swapQuestion(setup.courseId, base, q, items.map((x) => x.id));
      setBusyId(null);
      if (!r.ok) return say({ who: "bank", text: r.error });
      if (!r.item) return say({ who: "bank", text: `No other question like question ${index + 1} in the bank (same kind and marks).` });
      changed();
      setItems((cur) => cur.map((x, i) => (i === index ? r.item! : x)));
      say({ who: "bank", text: `Swapped question ${index + 1}.` });
    });
  }

  const remove = (index: number) => {
    changed();
    setItems((cur) => cur.filter((_, i) => i !== index));
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    changed();
    setItems((cur) => {
      const next = [...cur];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x);
      return next;
    });
  };
  const update = (id: string, patch: Partial<Item>) => {
    changed();
    setItems((cur) => cur.map((q) => (q.id === id ? { ...q, ...patch, edited: true } : q)));
  };

  function onRequest(e?: React.FormEvent) {
    e?.preventDefault();
    const text = request.trim();
    if (!text) return;
    setRequest("");
    say({ who: "you", text });
    const intent = parseRequest(text);
    switch (intent.action) {
      case "help":
        return say({ who: "bank", text: `${intent.reason} ${NOT_AI_NOTE}`, examples: true });
      case "reset":
        changed();
        setItems([]);
        setLastFind(null);
        setTitle("");
        return say({ who: "bank", text: "Started over. The paper is empty." });
      case "remove":
        if (!items[intent.number - 1]) return say({ who: "bank", text: `There's no question ${intent.number}. The paper has ${items.length}.` });
        remove(intent.number - 1);
        return say({ who: "bank", text: `Removed question ${intent.number}.` });
      case "move":
        if (!items[intent.number - 1] || intent.to < 1 || intent.to > items.length) return say({ who: "bank", text: `Questions are numbered 1 to ${items.length}.` });
        move(intent.number - 1, intent.to - 1);
        return say({ who: "bank", text: `Moved question ${intent.number} to ${intent.to}.` });
      case "swap":
        return swap(intent.number - 1);
      case "build": {
        if (intent.level) setLevel(intent.level);
        if (intent.paper) setPaper(intent.paper);
        const input: FindInput = {
          subjectId: intent.subjectId,
          programmeId: intent.programmeId,
          boardId: intent.boardId,
          level: intent.level ?? (level || null),
          paper: intent.paper,
          topic: intent.topic,
          kind: intent.kind,
          count: intent.count ?? (intent.totalMarks ? null : intent.marksEach ? 3 : 10),
          totalMarks: intent.totalMarks,
          marksEach: intent.marksEach,
        };
        say({
          who: "bank",
          text: `Looking for: ${describeRequest(intent, {
            programme: intent.programmeId ? setup.programmes[intent.programmeId] : undefined,
            subject: intent.subjectId ? (setup.subjects[intent.subjectId] ?? intent.subjectId) : undefined,
          })}.`,
        });
        return find(input, intent.add, intent.saveAs, text);
      }
    }
  }

  function onFilters() {
    say({ who: "you", text: `Filters: ${[levelInfo?.label, paper || "any paper", topics.length ? topics.join(", ") : "all topics", kind === "any" ? null : kind === "mcq" ? "MCQs" : "written", by === "count" ? `${amount} questions` : `${amount} marks`].filter(Boolean).join(" · ")}` });
    find(
      { subjectId: null, programmeId: null, boardId: null, level: level || null, paper: paper || null, topic: null, topics, kind, count: by === "count" ? amount : null, totalMarks: by === "marks" ? amount : null, marksEach: null },
      false,
      null,
      null,
    );
  }

  const saveItems = () =>
    items.map((q) => ({ bankId: q.id.startsWith("new-") ? null : q.id, prompt: q.prompt, options: q.options, correct: q.correct, answer: q.answer, explanation: q.explanation, marks: q.marks, type: q.type }));

  function onSave(publish: boolean) {
    setError(null);
    start(async () => {
      const r = await savePaper(setup.courseId, { title, kind: saveKind, chapterId, batchId: batchId || null, publish, items: saveItems() });
      if (!r.ok) return setError(r.error);
      setSaved({ id: r.assessmentId, published: publish });
    });
  }

  function onCopyCheck() {
    start(async () => {
      const r = await checkCopiedWording(
        setup.courseId,
        items.map((q) => ({ prompt: q.prompt, sourceId: q.source.resourceId, answerSourceId: q.answerSource?.resourceId ?? null })),
      );
      setCopyFindings(r.ok ? r.findings : [{ level: "warn", text: r.error }]);
    });
  }

  function onExport() {
    const ref = (q: Item) => `${q.source.title}, page ${q.source.page}, question ${q.number}${q.edited ? " (edited)" : ""}`;
    const bytes = paperDocx({
      title: title || defaultTitle(null, saveKind),
      subtitle: [setup.context, format ? `${format.name} · ${format.duration}` : null].filter(Boolean).join(" · "),
      showReferences: showRefs,
      includeAnswers: withAnswers,
      questions: items.map((q) => ({
        prompt: q.prompt,
        marks: q.marks,
        options: q.type === "mcq" ? q.options : [],
        correct: q.correct,
        answer: q.answer,
        explanation: q.explanation && !/^Suggested from the course notes/.test(q.explanation) ? q.explanation : null,
        suggested: q.answerStatus === "suggested",
        reference: ref(q),
        written: q.type !== "mcq",
      })),
    });
    const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = docxFileName(fileName || title || "Paper");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-6">
        {/* Request box */}
        <section className="rise-in rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-labelledby="pm-request">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="pm-request" className="font-display text-lg font-semibold">Ask the question bank</h2>
            <p className="text-xs text-muted">
              {setup.bank.total.toLocaleString("en-IN")} questions for {setup.context || "this subject"} · {setup.bank.answered.toLocaleString("en-IN")} with official answers
            </p>
          </div>
          {log.length > 0 && (
            <div className="mb-3 max-h-64 space-y-2 overflow-y-auto pr-1" aria-live="polite">
              {log.map((l, i) => (
                <div key={i} className={`rise-in flex ${l.who === "you" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${l.who === "you" ? "bg-brand/10 text-ink" : "bg-line/40 text-ink"}`}>
                    <p>{l.text}</p>
                    {l.examples && <ExampleChips onPick={setRequest} />}
                  </div>
                </div>
              ))}
              <div ref={logEnd} />
            </div>
          )}
          <form onSubmit={onRequest} className="flex gap-2">
            <label htmlFor="pm-input" className="sr-only">Request</label>
            <input
              id="pm-input"
              value={request}
              onChange={(e) => setRequest(e.target.value)}
              placeholder={`e.g. ${EXAMPLES[0]}`}
              className={inputCls}
              autoComplete="off"
            />
            <Button type="submit" disabled={pending || !request.trim()}>
              {pending ? "Finding…" : "Go"}
            </Button>
          </form>
          <p className="mt-2 text-xs text-muted">{NOT_AI_NOTE}</p>
          {log.length === 0 && <ExampleChips onPick={setRequest} />}
        </section>

        {/* Filters */}
        <details className="rise-in group rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <summary className="cursor-pointer list-none font-display text-lg font-semibold">
            <span className="inline-block transition-transform duration-[var(--dur-ui)] group-open:rotate-90">›</span> Or choose with filters
          </summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {setup.levels.length > 1 && (
              <label className="text-sm">
                <span className="mb-1 block font-medium">Level</span>
                <select value={level} onChange={(e) => { setLevel(e.target.value); setPaper(""); }} className={inputCls}>
                  {setup.levels.map((l) => (
                    <option key={l.key} value={l.key}>{l.label}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-sm">
              <span className="mb-1 block font-medium">Paper</span>
              <select value={paper} onChange={(e) => setPaper(e.target.value)} className={inputCls}>
                <option value="">Any paper</option>
                {(levelInfo?.papers ?? []).map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name} · {p.format}{p.marks ? ` · ${p.marks} marks` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Questions</span>
              <select value={kind} onChange={(e) => setKind(e.target.value as QuestionKind)} className={inputCls}>
                <option value="any">MCQs and written</option>
                <option value="mcq">MCQs only</option>
                <option value="written">Written only</option>
              </select>
            </label>
            <div className="text-sm">
              <span className="mb-1 block font-medium">Size</span>
              <div className="flex gap-2">
                <input type="number" min={1} max={by === "count" ? 60 : 250} value={amount} onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))} className={`${inputCls} w-24`} aria-label={by === "count" ? "Number of questions" : "Total marks"} />
                <select value={by} onChange={(e) => setBy(e.target.value as "count" | "marks")} className={inputCls} aria-label="Count by">
                  <option value="count">questions</option>
                  <option value="marks">marks in total</option>
                </select>
              </div>
            </div>
            {setup.topics.length > 0 && (
              <fieldset className="text-sm sm:col-span-2">
                <legend className="mb-2 font-medium">Topics <span className="font-normal text-muted">(none ticked = all)</span></legend>
                <div className="flex flex-wrap gap-2">
                  {setup.topics.map((tp) => {
                    const on = topics.includes(tp);
                    return (
                      <button
                        key={tp}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTopics((cur) => (on ? cur.filter((x) => x !== tp) : [...cur, tp]))}
                        className={`rounded-full border px-3 py-1 text-xs transition-[background-color,border-color,color,translate] duration-[var(--dur-ui)] ease-out active:scale-[0.97] ${on ? "border-brand-strong/40 bg-brand/10 text-brand-strong" : "border-line text-muted hover:border-brand-strong/30 hover:text-ink"}`}
                      >
                        {tp}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
          </div>
          <div className="mt-4 flex justify-end">
            <Button onClick={onFilters} disabled={pending}>{pending ? "Finding…" : "Find questions"}</Button>
          </div>
        </details>

        {/* The paper */}
        <section aria-labelledby="pm-paper">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="pm-paper" className="font-display text-xl font-semibold">The paper</h2>
            {items.length > 0 && <p className="text-sm text-muted tabular-nums">{items.length} question{items.length === 1 ? "" : "s"} · {total} marks</p>}
          </div>
          {items.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-surface px-6 py-10 text-center text-sm text-muted">
              No questions yet. Type a request above, or choose with filters.
            </p>
          ) : (
            <ol className="space-y-3">
              {items.map((q, i) => (
                <QuestionCard
                  key={q.id}
                  q={q}
                  n={i + 1}
                  last={i === items.length - 1}
                  editing={editing === q.id}
                  busy={busyId === q.id}
                  disabled={pending}
                  onEdit={() => setEditing(editing === q.id ? null : q.id)}
                  onUp={() => move(i, i - 1)}
                  onDown={() => move(i, i + 1)}
                  onSwap={() => swap(i)}
                  onRemove={() => remove(i)}
                  onChange={(patch) => update(q.id, patch)}
                />
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* Checks, save, export */}
      <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
        <section className="rise-in rounded-2xl border border-line bg-surface p-4" aria-labelledby="pm-checks">
          <h2 id="pm-checks" className="mb-2 font-display text-lg font-semibold">Checks</h2>
          <ul className="space-y-1.5 text-sm">
            {[...findings, ...(copyFindings ?? [])].map((f, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className={f.level === "warn" ? "text-amber-600" : f.level === "ok" ? "text-emerald-600" : "text-muted"}>
                  {f.level === "warn" ? "!" : f.level === "ok" ? "✓" : "·"}
                </span>
                <span className={f.level === "info" ? "text-muted" : ""}>{f.text}</span>
              </li>
            ))}
          </ul>
          {items.length > 0 && !copyFindings && (
            <Button variant="secondary" className="mt-3 w-full" onClick={onCopyCheck} disabled={pending}>
              Check wording against our files
            </Button>
          )}
        </section>

        <section className="rise-in rounded-2xl border border-line bg-surface p-4" aria-labelledby="pm-save">
          <h2 id="pm-save" className="mb-3 font-display text-lg font-semibold">Save to Quizzes</h2>
          <div className="space-y-3 text-sm">
            <label className="block">
              <span className="mb-1 block font-medium">Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder={defaultTitle(null, saveKind)} />
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-line/40 p-1" role="radiogroup" aria-label="Save as">
              {ASSESSMENT_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={saveKind === k}
                  onClick={() => setSaveKind(k)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-semibold transition-[background-color,color,box-shadow] duration-[var(--dur-ui)] ${saveKind === k ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
                >
                  {ASSESSMENT_KIND_LABEL[k]}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1 block font-medium">Chapter</span>
              <select value={chapterId} onChange={(e) => setChapterId(e.target.value)} className={inputCls}>
                {setup.chapters.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block font-medium">For</span>
              <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className={inputCls}>
                <option value="">All batches of this course</option>
                {setup.batches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>
            {setup.chapters.length === 0 && <p className="text-amber-700">Add a chapter to this course first: quizzes belong to a chapter.</p>}
            {error && <p role="alert" className="text-red-600">{error}</p>}
            {saved ? (
              <p role="status" className="rise-in rounded-xl bg-brand/10 px-3 py-2 text-brand-strong">
                {saved.published ? "Saved and published." : "Saved as a draft."}{" "}
                <Link href={`/teach/courses/${setup.courseId}/quizzes/${saved.id}`} className="font-semibold underline">Open it in Quizzes</Link>
              </p>
            ) : (
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" disabled={pending || !items.length || !chapterId} onClick={() => onSave(false)}>Save draft</Button>
                <Button className="flex-1" disabled={pending || !items.length || !chapterId} onClick={() => onSave(true)}>Save and share</Button>
              </div>
            )}
          </div>
        </section>

        <section className="rise-in rounded-2xl border border-line bg-surface p-4" aria-labelledby="pm-export">
          <h2 id="pm-export" className="mb-3 font-display text-lg font-semibold">Export to Word</h2>
          <div className="space-y-3 text-sm">
            <label className="block">
              <span className="mb-1 block font-medium">File name</span>
              <input value={fileName} onChange={(e) => setFileName(e.target.value)} className={inputCls} placeholder={docxFileName(title || "Paper")} />
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={showRefs} onChange={(e) => setShowRefs(e.target.checked)} className="size-4 accent-[var(--color-brand-strong)]" />
              Show references (paper, page, question)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={withAnswers} onChange={(e) => setWithAnswers(e.target.checked)} className="size-4 accent-[var(--color-brand-strong)]" />
              Add answers and mark scheme at the end
            </label>
            <Button variant="secondary" className="w-full" disabled={!items.length} onClick={onExport}>Download .docx</Button>
          </div>
        </section>
      </aside>
    </div>
  );
}

function ExampleChips({ onPick }: { onPick: (s: string) => void }) {
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {EXAMPLES.slice(0, 6).map((ex) => (
        <button
          key={ex}
          type="button"
          onClick={() => {
            onPick(ex);
            document.getElementById("pm-input")?.focus();
          }}
          className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-muted transition-[border-color,color,translate] duration-[var(--dur-ui)] ease-out hover:-translate-y-px hover:border-brand-strong/30 hover:text-ink active:scale-[0.97]"
        >
          {ex}
        </button>
      ))}
    </div>
  );
}

function QuestionCard({
  q, n, last, editing, busy, disabled, onEdit, onUp, onDown, onSwap, onRemove, onChange,
}: {
  q: Item; n: number; last: boolean; editing: boolean; busy: boolean; disabled: boolean;
  onEdit: () => void; onUp: () => void; onDown: () => void; onSwap: () => void; onRemove: () => void; onChange: (p: Partial<Item>) => void;
}) {
  const btn = "rounded-lg px-2 py-1 text-xs font-medium text-muted transition-colors hover:bg-line/50 hover:text-ink disabled:opacity-40";
  const answerNote =
    q.answerStatus === "suggested"
      ? "Suggested answer * (from the course notes): check it"
      : q.answerSource
        ? `Answer from ${q.answerSource.title}`
        : q.type === "mcq"
          ? "No answer yet"
          : null;
  return (
    <li className={`rise-in rounded-2xl border bg-surface p-4 transition-[border-color,box-shadow,opacity] duration-[var(--dur-ui)] hover:shadow-sm ${busy ? "opacity-50" : ""} ${editing ? "border-brand-strong/40" : "border-line"}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-display text-base font-semibold">Question {n}</span>
        <span className="rounded-full bg-brand/10 px-2 py-0.5 font-semibold text-brand-strong tabular-nums">{q.marks} mark{q.marks === 1 ? "" : "s"}</span>
        <span className="rounded-full bg-line/60 px-2 py-0.5 text-muted">{TYPE_LABEL[q.type]}</span>
        {q.topic && <span className="rounded-full bg-line/60 px-2 py-0.5 text-muted">{q.topic}</span>}
        {q.edited && <span className="text-muted">Edited</span>}
        <span className="ml-auto flex gap-0.5">
          <button className={btn} onClick={onUp} disabled={disabled || n === 1} aria-label={`Move question ${n} up`}>↑</button>
          <button className={btn} onClick={onDown} disabled={disabled || last} aria-label={`Move question ${n} down`}>↓</button>
          <button className={btn} onClick={onSwap} disabled={disabled}>Swap</button>
          <button className={btn} onClick={onEdit} aria-expanded={editing}>{editing ? "Done" : "Edit"}</button>
          <button className={`${btn} hover:text-red-600`} onClick={onRemove} disabled={disabled}>Remove</button>
        </span>
      </div>

      {editing ? (
        <div className="space-y-2 text-sm">
          <textarea value={q.prompt} onChange={(e) => onChange({ prompt: e.target.value })} rows={4} className={inputCls} aria-label={`Question ${n} text`} />
          {q.type === "mcq" &&
            q.options.map((o, k) => (
              <div key={k} className="flex items-center gap-2">
                <input type="radio" name={`correct-${q.id}`} checked={q.correct === k} onChange={() => onChange({ correct: k, answerStatus: "official" })} aria-label={`Option ${LETTERS[k]} is correct`} className="accent-[var(--color-brand-strong)]" />
                <span className="w-4 font-semibold">{LETTERS[k]}</span>
                <input value={o} onChange={(e) => onChange({ options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} className={inputCls} aria-label={`Option ${LETTERS[k]}`} />
              </div>
            ))}
          <label className="flex items-center gap-2">
            <span className="font-medium">Marks</span>
            <input type="number" min={1} max={50} value={q.marks} onChange={(e) => onChange({ marks: Math.max(1, Number(e.target.value) || 1) })} className={`${inputCls} w-20`} />
          </label>
          {q.type !== "mcq" && (
            <textarea value={q.answer ?? ""} onChange={(e) => onChange({ answer: e.target.value, answerStatus: e.target.value ? "official" : "none" })} rows={3} className={inputCls} placeholder="Answer / mark scheme" aria-label={`Question ${n} answer`} />
          )}
          <textarea value={q.explanation ?? ""} onChange={(e) => onChange({ explanation: e.target.value })} rows={2} className={inputCls} placeholder={q.type === "mcq" ? "Why this answer is right (shown to students after the quiz)" : "Notes for marking (optional)"} aria-label={`Question ${n} reason`} />
        </div>
      ) : (
        <>
          <p className="whitespace-pre-line text-sm leading-relaxed">{q.prompt}</p>
          {q.type === "mcq" && (
            <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {q.options.map((o, k) => (
                <li key={k} className={`rounded-lg px-2 py-1 ${q.correct === k ? "bg-emerald-50 text-emerald-800" : ""}`}>
                  <span className="mr-1.5 font-semibold">{LETTERS[k]}</span>
                  {o}
                  {q.correct === k && <span className="ml-1">{q.answerStatus === "suggested" ? "*" : "✓"}</span>}
                </li>
              ))}
            </ol>
          )}
          {q.type !== "mcq" && (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-muted hover:text-ink">{q.answer ? "Mark scheme" : "No answer yet"}</summary>
              {q.answer && <p className="mt-1 whitespace-pre-line rounded-lg bg-line/30 px-3 py-2">{q.answer}</p>}
            </details>
          )}
        </>
      )}
      <p className="mt-2 text-xs text-muted">
        {q.source.title}, page {q.source.page}, question {q.number}
        {answerNote ? ` · ${answerNote}` : ""}
      </p>
    </li>
  );
}
