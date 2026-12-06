"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Option = { id: string; body: string; is_correct: boolean; position: number };
type Question = { id: string; prompt: string; explanation: string | null; marks: number; position: number; options: Option[] };
type Quiz = { id: string; pass_percent: number; questions: Question[] } | null;

export function QuizEditor({ lessonId, quiz }: { lessonId: string; quiz: Quiz }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  // Create quiz if it doesn't exist yet
  const createQuiz = () => {
    startTransition(async () => {
      const supabase = createClient();
      await supabase.from("quizzes").insert({ lesson_id: lessonId, pass_percent: 60 });
      router.refresh();
    });
  };

  if (!quiz) {
    return (
      <div className="rounded-2xl border border-dashed border-line p-6 text-center">
        <p className="mb-3 text-sm text-muted">No quiz set up for this lesson yet.</p>
        <button onClick={createQuiz} disabled={isPending} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition">
          {isPending ? "Creating…" : "Create quiz"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Quiz questions</h2>
        <span className="text-sm text-muted">Pass: {quiz.pass_percent}%</span>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {[...quiz.questions].sort((a, b) => a.position - b.position).map((q, qi) => (
        <QuestionCard key={q.id} q={q} index={qi} onRefresh={() => router.refresh()} />
      ))}

      <AddQuestionForm quizId={quiz.id} nextPosition={quiz.questions.length} onDone={() => router.refresh()} />
    </div>
  );
}

function QuestionCard({ q, index, onRefresh }: { q: Question; index: number; onRefresh: () => void }) {
  const [editing, setEditing] = useState(false);
  const [prompt, setPrompt] = useState(q.prompt);
  const [explanation, setExplanation] = useState(q.explanation ?? "");
  const [marks, setMarks] = useState(q.marks.toString());
  const [options, setOptions] = useState(q.options.sort((a, b) => a.position - b.position));
  const [isPending, startTransition] = useTransition();

  const save = () => {
    startTransition(async () => {
      const supabase = createClient();
      await supabase.from("questions").update({ prompt: prompt.trim(), explanation: explanation || null, marks: parseInt(marks) || 1 }).eq("id", q.id);
      // Update options
      for (const o of options) {
        await supabase.from("options").update({ body: o.body, is_correct: o.is_correct }).eq("id", o.id);
      }
      setEditing(false);
      onRefresh();
    });
  };

  const opts = [...options].sort((a, b) => a.position - b.position);

  if (!editing) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex justify-between gap-2">
          <p className="text-sm font-medium">{index + 1}. {q.prompt}</p>
          <button onClick={() => setEditing(true)} className="text-xs text-brand-strong hover:underline shrink-0">Edit</button>
        </div>
        <ul className="mt-2 space-y-1">
          {opts.map((o) => (
            <li key={o.id} className={`text-xs px-3 py-1.5 rounded-lg ${o.is_correct ? "bg-brand/10 text-brand-strong font-semibold" : "text-muted"}`}>
              {o.is_correct ? "✓ " : ""}{o.body}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-brand bg-surface p-5 space-y-3">
      <div className="space-y-1">
        <label className="text-xs font-semibold">Question</label>
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2}
          className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand" />
      </div>
      <div className="space-y-2">
        <label className="text-xs font-semibold">Options (tick the correct answer)</label>
        {opts.map((o, oi) => (
          <div key={o.id} className="flex items-center gap-2">
            <input type="radio" name={`correct-${q.id}`} checked={o.is_correct}
              onChange={() => setOptions(opts.map((x, xi) => ({ ...x, is_correct: xi === oi })))}
              className="shrink-0" />
            <input value={o.body} onChange={(e) => {
              const next = [...opts]; next[oi] = { ...next[oi], body: e.target.value }; setOptions(next);
            }} className="flex-1 rounded-xl border border-line bg-bg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand" />
          </div>
        ))}
      </div>
      <div className="flex gap-3 items-center">
        <div>
          <label className="text-xs font-semibold mr-2">Marks</label>
          <input type="number" value={marks} onChange={(e) => setMarks(e.target.value)} className="w-16 rounded-xl border border-line bg-bg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand" />
        </div>
        <div className="flex-1">
          <label className="text-xs font-semibold mr-2">Explanation (optional)</label>
          <input value={explanation} onChange={(e) => setExplanation(e.target.value)} className="w-full rounded-xl border border-line bg-bg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand" />
        </div>
      </div>
      <div className="flex gap-2">
        <button onClick={save} disabled={isPending} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition">
          {isPending ? "Saving…" : "Save"}
        </button>
        <button onClick={() => setEditing(false)} className="text-sm text-muted hover:text-ink">Cancel</button>
      </div>
    </div>
  );
}

function AddQuestionForm({ quizId, nextPosition, onDone }: { quizId: string; nextPosition: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [opts, setOpts] = useState(["", "", "", ""]);
  const [correctIdx, setCorrectIdx] = useState(0);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState("");

  const submit = () => {
    if (!prompt.trim() || opts.some((o) => !o.trim())) { setError("Fill in all fields."); return; }
    setError("");
    startTransition(async () => {
      const supabase = createClient();
      const { data: q, error: qErr } = await supabase.from("questions").insert({
        quiz_id: quizId,
        prompt: prompt.trim(),
        marks: 1,
        position: nextPosition,
      }).select("id").single();
      if (qErr || !q) { setError(qErr?.message ?? "Failed"); return; }
      await supabase.from("options").insert(
        opts.map((body, i) => ({ question_id: q.id, body: body.trim(), is_correct: i === correctIdx, position: i }))
      );
      setPrompt(""); setOpts(["", "", "", ""]); setCorrectIdx(0); setOpen(false);
      onDone();
    });
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-sm font-semibold text-brand-strong hover:underline">
        + Add question
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-dashed border-brand bg-surface p-5 space-y-3">
      <h3 className="text-sm font-semibold">New MCQ question</h3>
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={2} placeholder="Question prompt…"
        className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-brand" />
      <div className="space-y-2">
        {opts.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input type="radio" name="new-correct" checked={correctIdx === i} onChange={() => setCorrectIdx(i)} />
            <input value={o} onChange={(e) => { const n = [...opts]; n[i] = e.target.value; setOpts(n); }}
              placeholder={`Option ${String.fromCharCode(65 + i)}`}
              className="flex-1 rounded-xl border border-line bg-bg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand" />
          </div>
        ))}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button onClick={submit} disabled={isPending} className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition">
          {isPending ? "Adding…" : "Add question"}
        </button>
        <button onClick={() => setOpen(false)} className="text-sm text-muted hover:text-ink">Cancel</button>
      </div>
    </div>
  );
}
