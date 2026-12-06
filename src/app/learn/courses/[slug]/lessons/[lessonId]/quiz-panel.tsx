"use client";

import { useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";

type Option = { id: string; body: string; is_correct: boolean; position: number };
type Question = { id: string; prompt: string; explanation: string | null; marks: number; position: number; options: Option[] };
type Quiz = { id: string; pass_percent: number; questions: Question[] };

export function QuizPanel({
  quiz,
  studentId,
}: {
  quiz: Quiz;
  studentId: string;
}) {
  const questions = [...quiz.questions].sort((a, b) => a.position - b.position);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState<{ earned: number; max: number } | null>(null);
  const [isPending, startTransition] = useTransition();

  const pick = (qId: string, oId: string) => {
    if (submitted) return;
    setAnswers((a) => ({ ...a, [qId]: oId }));
  };

  const submit = () => {
    startTransition(async () => {
      let earned = 0;
      let max = 0;
      for (const q of questions) {
        max += q.marks;
        const chosen = answers[q.id];
                if (q.options.some((o) => o.is_correct && o.id === chosen)) earned += q.marks;
      }
      const supabase = createClient();
      await supabase.from("quiz_attempts").insert({
        quiz_id: quiz.id,
        student_id: studentId,
        answers,
        score: earned,
        max_score: max,
      });
      setScore({ earned, max });
      setSubmitted(true);
    });
  };

  const pct = score ? Math.round((score.earned / score.max) * 100) : 0;
  const passed = score ? pct >= quiz.pass_percent : false;

  return (
    <section className="rounded-2xl border border-line bg-surface p-6 space-y-6">
      <h2 className="font-semibold text-lg">Quiz</h2>

      {submitted && score && (
        <div className={`rounded-xl p-4 text-sm font-semibold ${passed ? "bg-brand/10 text-brand-strong" : "bg-amber-50 text-amber-700"}`}>
          {passed ? "✓ Passed!" : "Not passed — review the answers below and try again."}{" "}
          {score.earned} / {score.max} marks ({pct}%)
        </div>
      )}

      <ol className="space-y-6">
        {questions.map((q, qi) => {
          const chosenId = answers[q.id];
                    const opts = [...q.options].sort((a, b) => a.position - b.position);
          return (
            <li key={q.id} className="space-y-3">
              <p className="font-medium text-sm">
                {qi + 1}. {q.prompt}{" "}
                <span className="text-xs text-muted">({q.marks} {q.marks === 1 ? "mark" : "marks"})</span>
              </p>
              <ul className="space-y-2">
                {opts.map((o) => {
                  const isChosen = chosenId === o.id;
                  const isCorrect = o.is_correct;
                  let cls = "cursor-pointer border-line";
                  if (submitted) {
                    if (isCorrect) cls = "border-brand bg-brand/10 cursor-default";
                    else if (isChosen && !isCorrect) cls = "border-red-400 bg-red-50 cursor-default";
                    else cls = "border-line cursor-default opacity-60";
                  } else if (isChosen) cls = "border-brand bg-brand/10";
                  return (
                    <li
                      key={o.id}
                      onClick={() => pick(q.id, o.id)}
                      className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${cls}`}
                    >
                      <span
                        className={`size-4 shrink-0 rounded-full border-2 ${isChosen ? "border-brand bg-brand" : "border-line"}`}
                      />
                      {o.body}
                    </li>
                  );
                })}
              </ul>
              {submitted && q.explanation && (
                <p className="text-xs text-muted pl-1">💡 {q.explanation}</p>
              )}
            </li>
          );
        })}
      </ol>

      {!submitted && (
        <button
          onClick={submit}
          disabled={isPending || Object.keys(answers).length < questions.length}
          className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {isPending ? "Submitting…" : "Submit quiz"}
        </button>
      )}
    </section>
  );
}
