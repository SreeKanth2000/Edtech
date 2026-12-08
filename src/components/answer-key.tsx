export type KeyQuestion = {
  id: string;
  type: "mcq" | "true_false" | "short_answer";
  prompt: string;
  options: { id: string; label: string }[];
  answer: string;
  explanation: string | null;
  marks: number;
};

/** A teacher's marks and comment for one question. */
export type QuestionGrade = { marks: number; comment: string | null };

/**
 * One student's answers against the answer key, with each explanation. Used
 * by students and teachers. With `grades`, shows the teacher's marks and
 * comment for each question.
 */
export function AnswerKey({
  questions,
  answers,
  grades,
}: {
  questions: KeyQuestion[];
  answers: Record<string, string>;
  grades?: Record<string, QuestionGrade>;
}) {
  return (
    <ol className="space-y-4">
      {questions.map((q, i) => {
        const given = answers[q.id] ?? "";
        const label = (id: string) => q.options.find((o) => o.id === id)?.label ?? id;
        const right = q.type !== "short_answer" && given === q.answer;
        const grade = grades?.[q.id];
        return (
          <li key={q.id} className="space-y-2">
            <p className="text-sm font-medium">
              {i + 1}. {q.prompt} <span className="text-xs text-muted">({q.marks} mark{q.marks === 1 ? "" : "s"})</span>
            </p>
            {q.type === "short_answer" ? (
              <>
                <p className="text-sm"><span className="text-muted">Answer given:</span> {given || "—"}</p>
                <p className="text-sm"><span className="text-muted">Model answer:</span> {q.answer}</p>
                {!grade && <p className="text-xs text-muted">Short answers aren&apos;t auto-marked: compare with the model answer.</p>}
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
            {grade && (
              <p className="text-sm">
                <span className="font-semibold text-brand-strong">
                  Teacher&apos;s mark: {Number(grade.marks)} / {q.marks}
                </span>
                {grade.comment && <span className="text-muted"> · {grade.comment}</span>}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
