"use client";

import { QuestionHead } from "@/components/rich-text";

import { useState, useTransition } from "react";
import type { KeyQuestion } from "@/components/answer-key";
import { statusLabel } from "@/lib/labels";
import {
  addQuestion,
  deleteQuestion,
  regenerateQuestion,
  saveQuestion,
  writeExplanation,
  type QuestionInput,
} from "../actions";

type Q = KeyQuestion & { difficulty: string; source_lesson_id: string | null };
type QType = KeyQuestion["type"];

const TYPE_LABELS: Record<QType, string> = { mcq: "Multiple choice", true_false: "True / false", short_answer: "Short answer" };
const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";
const primary = "rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition";
const link = "text-xs font-semibold text-brand-strong hover:underline disabled:opacity-40";

export function QuestionList({
  courseId,
  assessmentId,
  questions,
  lessonTitles,
  aiReady,
}: {
  courseId: string;
  assessmentId: string;
  questions: Q[];
  lessonTitles: Record<string, string>;
  aiReady: boolean;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="space-y-4">
      <h2 className="font-semibold">Questions ({questions.length})</h2>
      {!aiReady && (
        <p className="text-sm text-muted">AI generation isn&apos;t set up yet, so the AI buttons are off. You can still add, edit and delete questions, answers and explanations yourself.</p>
      )}
      {questions.length === 0 && <p className="text-sm text-muted">No questions yet. Add the first one below.</p>}
      {questions.map((q, i) => (
        <QuestionCard key={q.id} q={q} index={i} courseId={courseId} assessmentId={assessmentId} aiReady={aiReady} lessonTitle={q.source_lesson_id ? lessonTitles[q.source_lesson_id] : undefined} />
      ))}
      {adding ? (
        <QuestionForm
          heading="New question"
          onCancel={() => setAdding(false)}
          onSave={async (v) => {
            const res = await addQuestion(courseId, assessmentId, v);
            if (res.ok) setAdding(false);
            return res;
          }}
        />
      ) : (
        <button onClick={() => setAdding(true)} className="text-sm font-semibold text-brand-strong hover:underline">
          + Add question manually
        </button>
      )}
    </section>
  );
}

function QuestionCard({
  q,
  index,
  courseId,
  assessmentId,
  aiReady,
  lessonTitle,
}: {
  q: Q;
  index: number;
  courseId: string;
  assessmentId: string;
  aiReady: boolean;
  lessonTitle?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"" | "regen" | "explain" | "delete">("");
  const [error, setError] = useState("");
  const [, startTransition] = useTransition();

  const run = (kind: "regen" | "explain" | "delete", fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError("");
    setBusy(kind);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(("error" in res && res.error) || "Something went wrong.");
      setBusy("");
    });
  };

  if (editing) {
    return (
      <QuestionForm
        heading={`Edit question ${index + 1}`}
        initial={q}
        onCancel={() => setEditing(false)}
        onSave={async (v) => {
          const res = await saveQuestion(courseId, assessmentId, q.id, v);
          if (res.ok) setEditing(false);
          return res;
        }}
      />
    );
  }


  return (
    <div className="rounded-2xl border border-line bg-surface p-5 space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <QuestionHead n={index + 1} prompt={q.prompt} className="min-w-0 flex-1" />
        <span className="text-xs text-muted">
          {TYPE_LABELS[q.type]} · {statusLabel(q.difficulty)} · {q.marks} mark{q.marks === 1 ? "" : "s"}
        </span>
      </div>
      {q.type !== "short_answer" ? (
        <ul className="space-y-1">
          {q.options.map((o) => (
            <li key={o.id} className={`text-xs px-3 py-1.5 rounded-lg ${o.id === q.answer ? "bg-emerald-50 text-emerald-800 font-semibold ring-1 ring-emerald-200" : "text-muted"}`}>
              {o.id === q.answer ? "✓ " : ""}{o.label}
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-900"><span className="font-semibold">Mark scheme (teachers only):</span> <span className="whitespace-pre-wrap">{q.answer}</span></div>
      )}
      {q.explanation ? (
        <p className="rounded-xl bg-line/30 px-3 py-2 text-xs"><span className="font-semibold">Reason (teachers only):</span> {q.explanation}</p>
      ) : (
        <p className="text-xs text-muted">No reason yet. Students never see answers or reasons, only their score and feedback.</p>
      )}
      {lessonTitle && <p className="text-xs text-muted">From: {lessonTitle}</p>}
      <div className="flex flex-wrap gap-4">
        <button onClick={() => setEditing(true)} disabled={!!busy} className={link}>Edit</button>
        <button onClick={() => run("regen", () => regenerateQuestion(courseId, assessmentId, q.id))} disabled={!!busy || !aiReady} className={link}>
          {busy === "regen" ? "Regenerating…" : "Regenerate this question"}
        </button>
        {!q.explanation && (
          <button onClick={() => run("explain", () => writeExplanation(courseId, assessmentId, q.id))} disabled={!!busy || !aiReady} className={link}>
            {busy === "explain" ? "Writing…" : "Write explanation with AI"}
          </button>
        )}
        <button
          onClick={() => confirm("Delete this question?") && run("delete", () => deleteQuestion(courseId, assessmentId, q.id))}
          disabled={!!busy}
          className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-40"
        >
          {busy === "delete" ? "Deleting…" : "Delete"}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

const BLANK_OPTIONS = ["a", "b", "c", "d"].map((id) => ({ id, label: "" }));

function QuestionForm({
  heading,
  initial,
  onSave,
  onCancel,
}: {
  heading: string;
  initial?: Q;
  onSave: (v: QuestionInput) => Promise<{ ok: boolean; error?: string }>;
  onCancel: () => void;
}) {
  const [type, setType] = useState<QType>(initial?.type ?? "mcq");
  const [difficulty, setDifficulty] = useState<QuestionInput["difficulty"]>((initial?.difficulty as QuestionInput["difficulty"]) ?? "medium");
  const [prompt, setPrompt] = useState(initial?.prompt ?? "");
  const [options, setOptions] = useState(initial?.type === "mcq" ? initial.options : BLANK_OPTIONS);
  const [answer, setAnswer] = useState(initial?.answer ?? (initial ? "" : "a"));
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [marks, setMarks] = useState(initial?.marks ?? 1);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const changeType = (t: QType) => {
    setType(t);
    setAnswer(t === "mcq" ? (options[0]?.id ?? "a") : t === "true_false" ? "true" : "");
  };

  const save = () => {
    setError("");
    startTransition(async () => {
      const res = await onSave({ type, difficulty, prompt, options, answer, explanation, marks });
      if (!res.ok) setError(res.error ?? "Couldn't save.");
    });
  };

  return (
    <div className="rounded-2xl border border-brand bg-surface p-5 space-y-3">
      <h3 className="text-sm font-semibold">{heading}</h3>
      <div className="flex flex-wrap gap-3">
        <select value={type} onChange={(e) => changeType(e.target.value as QType)} className={input}>
          {(Object.keys(TYPE_LABELS) as QType[]).map((t) => (
            <option key={t} value={t}>{TYPE_LABELS[t]}</option>
          ))}
        </select>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as QuestionInput["difficulty"])} className={input}>
          {["easy", "medium", "hard"].map((d) => (
            <option key={d} value={d}>{statusLabel(d)}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          Marks
          <input type="number" min={1} max={20} value={marks} onChange={(e) => setMarks(Number(e.target.value))} className={`w-20 ${input}`} />
        </label>
      </div>
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} placeholder="Question" className={`w-full resize-none ${input}`} />

      {type === "mcq" && (
        <div className="space-y-2">
          <p className="text-xs font-semibold">Options (select the correct one)</p>
          {options.map((o, i) => (
            <div key={o.id} className="flex items-center gap-2">
              <input type="radio" name={`answer-${heading}`} checked={answer === o.id} onChange={() => setAnswer(o.id)} />
              <input
                value={o.label}
                onChange={(e) => setOptions(options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                placeholder={`Option ${o.id.toUpperCase()}`}
                className={`flex-1 ${input}`}
              />
            </div>
          ))}
        </div>
      )}
      {type === "true_false" && (
        <div className="flex gap-4">
          {["true", "false"].map((v) => (
            <label key={v} className="flex items-center gap-2 text-sm">
              <input type="radio" name={`tf-${heading}`} checked={answer === v} onChange={() => setAnswer(v)} />
              {v === "true" ? "True" : "False"}
            </label>
          ))}
        </div>
      )}
      {type === "short_answer" && (
        <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} rows={2} placeholder="Model answer" className={`w-full resize-none ${input}`} />
      )}

      <textarea
        value={explanation}
        onChange={(e) => setExplanation(e.target.value)}
        rows={2}
        placeholder="Explanation for the answer key (optional)"
        className={`w-full resize-none ${input}`}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button onClick={save} disabled={isPending} className={primary}>{isPending ? "Saving…" : "Save"}</button>
        <button onClick={onCancel} className="text-sm text-muted hover:text-ink">Cancel</button>
      </div>
    </div>
  );
}
