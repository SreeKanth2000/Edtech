"use client";

import { useState, useTransition } from "react";
import { submitAssessment } from "./actions";

export type PaperQuestion = {
  id: string;
  type: "mcq" | "true_false" | "short_answer";
  prompt: string;
  options: { id: string; label: string }[];
  marks: number;
};

export function TakeForm({ slug, assessmentId, questions }: { slug: string; assessmentId: string; questions: PaperQuestion[] }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const unanswered = questions.filter((q) => !answers[q.id]?.trim()).length;

  const submit = () => {
    if (unanswered > 0 && !confirm(`${unanswered} question${unanswered === 1 ? " is" : "s are"} unanswered. Submit anyway?`)) return;
    setError("");
    startTransition(async () => {
      const res = await submitAssessment(slug, assessmentId, answers);
      if (!res.ok) setError(res.error);
    });
  };

  if (questions.length === 0) return <p className="text-sm text-muted">This assessment has no questions yet.</p>;

  return (
    <div className="space-y-4">
      {questions.map((q, i) => (
        <div key={q.id} className="rounded-2xl border border-line bg-surface p-5 space-y-3">
          <p className="text-sm font-medium">
            {i + 1}. {q.prompt} <span className="text-xs text-muted">({q.marks} mark{q.marks === 1 ? "" : "s"})</span>
          </p>
          {q.type === "short_answer" ? (
            <textarea
              value={answers[q.id] ?? ""}
              onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
              rows={3}
              className="w-full resize-y rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
          ) : (
            <div className="space-y-2">
              {q.options.map((o) => (
                <label
                  key={o.id}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-2.5 text-sm transition ${
                    answers[q.id] === o.id ? "border-brand bg-brand/10" : "border-line hover:bg-line/30"
                  }`}
                >
                  <input type="radio" name={q.id} checked={answers[q.id] === o.id} onChange={() => setAnswers({ ...answers, [q.id]: o.id })} />
                  {o.label}
                </label>
              ))}
            </div>
          )}
        </div>
      ))}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        onClick={submit}
        disabled={isPending}
        className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
      >
        {isPending ? "Submitting…" : "Submit answers"}
      </button>
    </div>
  );
}
