"use client";

import { useState, useTransition } from "react";
import Link from "@/components/app-link";
import { useRouter } from "next/navigation";
import type { KeyQuestion, QuestionGrade } from "@/components/answer-key";
import { gradeAttempt } from "../../../actions";
import { QuestionHead } from "@/components/rich-text";

const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

/**
 * Marks start from the teacher's saved marks, else the AI's suggestion, else
 * auto-marking: full marks for a correct choice, 0 for a wrong one, blank for
 * written answers.
 */
function startingMarks(q: KeyQuestion, given: string, grades: Record<string, QuestionGrade> | null, ai: Record<string, QuestionGrade>) {
  if (grades?.[q.id]) return String(Number(grades[q.id].marks));
  if (ai[q.id]) return String(Number(ai[q.id].marks));
  if (q.type === "short_answer") return "";
  return given === q.answer ? String(q.marks) : "0";
}

export function MarkForm({
  courseId,
  assessmentId,
  attemptId,
  questions,
  answers,
  grades,
  published,
  closes,
  ai,
  comment: initialComment,
}: {
  courseId: string;
  assessmentId: string;
  attemptId: string;
  questions: KeyQuestion[];
  answers: Record<string, string>;
  /** The teacher's saved marks, or null before the first save. */
  grades: Record<string, QuestionGrade> | null;
  published: boolean;
  /** When it closes ("29 Dec 2026, 3:08 pm IST"), or null with no closing time. */
  closes: string | null;
  /** The AI's suggestions (teachers only). */
  ai: Record<string, QuestionGrade>;
  comment: string;
}) {
  const router = useRouter();
  const [marks, setMarks] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, startingMarks(q, answers[q.id] ?? "", grades, ai)])),
  );
  const [comments, setComments] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, (grades ? grades[q.id]?.comment : ai[q.id]?.comment) || ""])),
  );
  const [comment, setComment] = useState(initialComment);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<"" | "draft" | "published" | "released">("");
  // Confirming asks when the student gets the corrected sheet; their overall mark they already see.
  const [release, setRelease] = useState<"now" | "close">("close");
  const [isPending, startTransition] = useTransition();

  const max = questions.reduce((n, q) => n + q.marks, 0);
  const total = questions.reduce((n, q) => n + (Number(marks[q.id]) || 0), 0);

  const save = (publish: boolean) => {
    setError("");
    setSaved("");
    const blank = questions.findIndex((q) => marks[q.id].trim() === "");
    if (blank !== -1) return setError(`Enter marks for question ${blank + 1}.`);
    const over = questions.findIndex((q) => {
      const n = Number(marks[q.id]);
      return !Number.isFinite(n) || n < 0 || n > q.marks;
    });
    if (over !== -1) return setError(`Question ${over + 1}: marks must be between 0 and ${questions[over].marks}.`);

    startTransition(async () => {
      const res = await gradeAttempt(
        courseId,
        assessmentId,
        attemptId,
        Object.fromEntries(questions.map((q) => [q.id, { marks: Number(marks[q.id]), comment: comments[q.id] ?? "" }])),
        comment,
        publish || published,
        publish && !published ? release : "close",
      );
      if (!res.ok) return setError(res.error);
      setSaved(publish && !published && release === "now" ? "released" : publish || published ? "published" : "draft");
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      {questions.map((q, i) => {
        const given = answers[q.id] ?? "";
        const label = (id: string) => q.options.find((o) => o.id === id)?.label ?? id;
        const right = q.type !== "short_answer" && given === q.answer;
        const suggestion = ai[q.id];
        return (
          <div key={q.id} className="rounded-2xl border border-line bg-surface p-5 space-y-3">
            <QuestionHead n={i + 1} prompt={q.prompt} marks={q.marks} />
            {q.type === "short_answer" ? (
              <>
                <p className="text-sm whitespace-pre-wrap">
                  <span className="text-muted">Answer given:</span> {given || "— (check the handwritten pages)"}
                </p>
                <p className="text-sm"><span className="text-muted">Model answer:</span> {q.answer}</p>
              </>
            ) : (
              <>
                <p className={`text-sm ${right ? "text-brand-strong" : "text-red-600"}`}>
                  {right ? "✓ Correct" : "✗ Incorrect"} · <span className="text-muted">Answer given:</span> {given ? label(given) : "—"}
                </p>
                {!right && <p className="text-sm"><span className="text-muted">Correct answer:</span> {label(q.answer)}</p>}
              </>
            )}
            {suggestion && (
              <p className="rounded-xl bg-brand/10 px-3 py-2 text-xs">
                <span className="font-semibold">AI suggests {Number(suggestion.marks)} / {q.marks}</span>
                {suggestion.comment ? ` · ${suggestion.comment}` : ""}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm">
                Marks
                <input
                  type="number"
                  min={0}
                  max={q.marks}
                  step={0.5}
                  value={marks[q.id]}
                  onChange={(e) => setMarks({ ...marks, [q.id]: e.target.value })}
                  className={`w-24 ${input}`}
                />
                <span className="text-muted">/ {q.marks}</span>
              </label>
              <input
                value={comments[q.id]}
                onChange={(e) => setComments({ ...comments, [q.id]: e.target.value })}
                maxLength={1000}
                placeholder="Comment on this answer (optional)"
                className={`min-w-0 flex-1 ${input}`}
              />
            </div>
          </div>
        );
      })}

      <div className="rounded-2xl border border-line bg-surface p-5 space-y-3">
        <p className="font-semibold">
          Total: {total} / {max}
        </p>
        <textarea
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="Overall comment for the student (optional)"
          className={`w-full resize-y ${input}`}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        {saved && (
          <p className="text-sm text-brand-strong">
            {saved === "released"
              ? "Confirmed. The student can see their corrected sheet now."
              : saved === "published"
                ? published
                  ? "Saved: the student sees the updated marks."
                  : `Confirmed. The student sees their corrected sheet ${closes ? `after the closing time (${closes})` : "when you release it"}.`
                : "Saved, not confirmed: the student sees only their overall mark."}{" "}
            <Link href="/teach/grading" className="font-semibold hover:underline">Back to the grading queue</Link>
          </p>
        )}
        <p className="text-xs text-muted">
          {published
            ? "This result has been released. Changes you save are shown to the student straight away."
            : "The AI's marks are a suggestion: confirm them or change them. The student already sees their overall mark; the corrected sheet (marks per question, correct answers, feedback) waits for your choice below."}
        </p>
        {!published && (
          <fieldset className="space-y-2 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-semibold">When you confirm, show the corrected sheet to this student</legend>
            {([
              ["now", "Now", "As soon as you confirm."],
              ["close", "After the closing time", closes ? `Automatically at ${closes}, or earlier if you release it for the batch.` : "When you release it for the batch (this one has no closing time)."],
            ] as const).map(([value, label, hint]) => (
              <label key={value} className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="radio" name={`release-${attemptId}`} value={value} checked={release === value} onChange={() => setRelease(value)} className="mt-1 accent-[var(--brand)]" />
                <span>
                  <span className="font-semibold">{label}</span>
                  <span className="block text-xs text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="flex flex-wrap gap-3">
          {published ? (
            <button
              onClick={() => save(true)}
              disabled={isPending || questions.length === 0}
              className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
            >
              {isPending ? "Saving…" : "Update released marks"}
            </button>
          ) : (
            <>
              <button
                onClick={() => save(false)}
                disabled={isPending || questions.length === 0}
                className="rounded-xl border border-line px-4 py-2 text-sm font-semibold disabled:opacity-40 hover:bg-line/30 transition"
              >
                {isPending ? "Saving…" : "Save without confirming"}
              </button>
              <button
                onClick={() => save(true)}
                disabled={isPending || questions.length === 0}
                className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
              >
                Confirm marks
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
