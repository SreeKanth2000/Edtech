export type KeyQuestion = {
  id: string;
  type: "mcq" | "true_false" | "short_answer";
  prompt: string;
  options: { id: string; label: string }[];
  answer: string;
  explanation: string | null;
  marks: number;
};

/** One student's answers against the answer key, with each explanation. Used by students and teachers. */
export function AnswerKey({ questions, answers }: { questions: KeyQuestion[]; answers: Record<string, string> }) {
  return (
    <ol className="space-y-4">
      {questions.map((q, i) => {
        const given = answers[q.id] ?? "";
        const label = (id: string) => q.options.find((o) => o.id === id)?.label ?? id;
        const right = q.type !== "short_answer" && given === q.answer;
        return (
          <li key={q.id} className="space-y-2">
            <p className="text-sm font-medium">
              {i + 1}. {q.prompt} <span className="text-xs text-muted">({q.marks} mark{q.marks === 1 ? "" : "s"})</span>
            </p>
            {q.type === "short_answer" ? (
              <>
                <p className="text-sm"><span className="text-muted">Answer given:</span> {given || "—"}</p>
                <p className="text-sm"><span className="text-muted">Model answer:</span> {q.answer}</p>
                <p className="text-xs text-muted">Short answers aren&apos;t auto-marked: compare with the model answer.</p>
              </>
            ) : (
              <>
                <p className={`text-sm ${right ? "text-brand-strong" : "text-red-600"}`}>
                  {right ? "✓ Correct" : "✗ Incorrect"} · <span className="text-muted">Answer given:</span> {given ? label(given) : "—"}
                </p>
                {!right && <p className="text-sm"><span className="text-muted">Correct answer:</span> {label(q.answer)}</p>}
              </>
            )}
            {q.explanation && <p className="rounded-xl bg-line/30 px-3 py-2 text-sm">{q.explanation}</p>}
          </li>
        );
      })}
    </ol>
  );
}
