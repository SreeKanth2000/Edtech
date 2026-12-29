"use client";

import { useEffect, useRef, useState } from "react";
import {
  ANSWER_FILE_ACCEPT,
  ANSWER_FILE_MAX_BYTES,
  ANSWER_FILE_MAX_COUNT,
  ANSWER_FILE_TYPES,
  answerFileType,
} from "@/lib/answer-files";
import { uploadFiles, type UploadedFiles } from "@/lib/upload-client";
import { beginPaper, submitAssessment } from "./actions";
import { QuestionHead } from "@/components/rich-text";

export type PaperQuestion = {
  id: string;
  type: "mcq" | "true_false" | "short_answer";
  prompt: string;
  options: { id: string; label: string }[];
  marks: number;
};

export function TakeForm({
  slug,
  assessmentId,
  questions,
  deadline,
}: {
  slug: string;
  assessmentId: string;
  questions: PaperQuestion[];
  /** ISO time the paper must be in by (time limit or close time), or null. */
  deadline: string | null;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<"next" | "back">("next");

  const unanswered = questions.filter((q) => !answers[q.id]?.trim()).length;
  const left = useCountdown(deadline);
  const autoSent = useRef(false);

  const pickFiles = (list: FileList | null) => {
    setError("");
    const picked = Array.from(list ?? []);
    const reject = (msg: string) => {
      setError(msg);
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
    };
    if (picked.length > ANSWER_FILE_MAX_COUNT) return reject(`Attach up to ${ANSWER_FILE_MAX_COUNT} files.`);
    const bad = picked.find((f) => !ANSWER_FILE_TYPES[answerFileType(f)]);
    if (bad) return reject(`"${bad.name}" must be a photo (JPEG, PNG, WebP) or a PDF.`);
    const big = picked.find((f) => f.size > ANSWER_FILE_MAX_BYTES);
    if (big) return reject(`"${big.name}" is larger than 10 MB.`);
    setFiles(picked);
  };

  const submit = async (auto = false) => {
    const note = files.length === 0 && unanswered > 0 ? `${unanswered} question${unanswered === 1 ? " is" : "s are"} unanswered. ` : "";
    if (!auto && !confirm(`${note}Submit your answers? You can only submit once.`)) return;
    setError("");
    setBusy(true);
    try {
      // Handwritten pages go to the student's own folder in the private R2 bucket first.
      let uploaded: UploadedFiles = { uploadId: "", files: [] };
      if (files.length > 0) {
        try {
          uploaded = await uploadFiles("tests", files, answerFileType, setStatus);
        } catch (e) {
          return setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
        }
      }

      setStatus("Submitting…");
      const res = await submitAssessment(slug, assessmentId, answers, uploaded);
      if (!res.ok) return setError(res.error);
      if (res.warning) alert(res.warning);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  };

  // Time's up: hand in what's there, once.
  useEffect(() => {
    if (left === 0 && !autoSent.current && !busy) {
      autoSent.current = true;
      void submit(true);
    }
  });

  if (questions.length === 0) return <p className="text-sm text-muted">This assessment has no questions yet.</p>;

  // One question at a time; the step after the last is "Review and submit".
  const total = questions.length;
  const onReview = step >= total;
  const q = onReview ? null : questions[step];
  const answered = total - unanswered;
  const go = (to: number) => {
    const next = Math.min(Math.max(to, 0), total);
    if (next === step) return;
    setDir(next > step ? "next" : "back");
    setStep(next);
  };
  const isAnswered = (id: string) => Boolean(answers[id]?.trim());

  return (
    <section aria-label="Your paper" className="glass-panel overflow-hidden rounded-3xl border border-line shadow-sm">
      <header className="space-y-3 border-b border-line px-5 pt-4 pb-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold" aria-live="polite">
            {onReview ? "Review and submit" : `Question ${step + 1} of ${total}`}
          </p>
          {left !== null && (
            <p
              role="timer"
              aria-live="off"
              className={`rounded-full border px-3 py-1 text-sm font-semibold tabular-nums ${
                left <= 60 ? "border-danger/40 bg-danger/10 text-danger" : "border-line bg-surface"
              }`}
            >
              {left === 0 ? "Time's up: sending…" : `Time left ${clock(left)}`}
            </p>
          )}
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="quiz-progress h-full rounded-full bg-brand" style={{ transform: `scaleX(${answered / total})` }} />
        </div>
        <nav aria-label="Questions" className="flex flex-wrap gap-1.5">
          {questions.map((x, i) => (
            <button
              key={x.id}
              type="button"
              onClick={() => go(i)}
              aria-current={i === step ? "step" : undefined}
              aria-label={`Question ${i + 1}${isAnswered(x.id) ? ", answered" : ", not answered"}`}
              className={`grid size-8 place-items-center rounded-lg text-xs font-semibold tabular-nums transition-[background-color,color,box-shadow] duration-[var(--dur-ui)] ${
                i === step
                  ? "bg-ink text-bg"
                  : isAnswered(x.id)
                    ? "bg-brand/15 text-brand-strong hover:bg-brand/25"
                    : "bg-line/60 text-muted hover:bg-line"
              }`}
            >
              {i + 1}
            </button>
          ))}
          <button
            type="button"
            onClick={() => go(total)}
            aria-current={onReview ? "step" : undefined}
            className={`h-8 rounded-lg px-3 text-xs font-semibold transition-[background-color,color] duration-[var(--dur-ui)] ${
              onReview ? "bg-ink text-bg" : "bg-line/60 text-muted hover:bg-line"
            }`}
          >
            Review
          </button>
        </nav>
      </header>

      <div className="min-h-64 px-5 py-5 sm:px-6">
        <div key={step} className={dir === "next" ? "quiz-q-next" : "quiz-q-back"}>
          {q ? (
            <div className="space-y-4">
              <QuestionHead n={step + 1} prompt={q.prompt} marks={q.marks} />
              {q.type === "short_answer" ? (
                <textarea
                  value={answers[q.id] ?? ""}
                  onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                  rows={5}
                  aria-label={`Your answer to question ${step + 1}`}
                  placeholder="Type your answer, or write it on paper and upload a photo on the Review step."
                  className="w-full resize-y rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                />
              ) : (
                <div role="radiogroup" aria-label={`Options for question ${step + 1}`} className="space-y-2">
                  {q.options.map((o, i) => (
                    <label
                      key={o.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-[background-color,border-color] duration-[var(--dur-ui)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${
                        answers[q.id] === o.id ? "border-brand bg-brand/10" : "border-line hover:bg-line/30"
                      }`}
                    >
                      <input type="radio" name={q.id} className="sr-only" checked={answers[q.id] === o.id} onChange={() => setAnswers({ ...answers, [q.id]: o.id })} />
                      <span
                        aria-hidden
                        className={`grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold transition-[background-color,border-color,color] duration-[var(--dur-ui)] ${
                          answers[q.id] === o.id ? "border-brand bg-brand text-white" : "border-line text-muted"
                        }`}
                      >
                        {q.type === "true_false" ? (i === 0 ? "T" : "F") : String.fromCharCode(65 + i)}
                      </span>
                      {o.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm">
                <span className="font-semibold">
                  {answered} of {total} answered.
                </span>{" "}
                {unanswered > 0 ? "Tap a grey number above to go back to a question you skipped." : "Every question has an answer."}
              </p>
              <div className="space-y-2 rounded-2xl border border-line bg-bg/60 p-4">
                <h2 className="text-sm font-semibold">Handwritten answers (optional)</h2>
                <p className="text-xs text-muted">
                  Wrote answers on paper? Upload clear photos or a PDF and write the question number on each page. Up to{" "}
                  {ANSWER_FILE_MAX_COUNT} files, 10 MB each.
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept={ANSWER_FILE_ACCEPT}
                  onChange={(e) => pickFiles(e.target.files)}
                  disabled={busy}
                  className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
                />
                {files.length > 0 && <p className="text-xs text-muted">{files.length} file{files.length === 1 ? "" : "s"} ready to upload with your answers.</p>}
              </div>
            </div>
          )}
        </div>
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 sm:px-6">
        <button
          type="button"
          onClick={() => go(step - 1)}
          disabled={step === 0 || busy}
          className="rounded-xl px-4 py-2.5 text-sm font-semibold text-muted transition-[background-color,color] duration-[var(--dur-ui)] hover:bg-line hover:text-ink disabled:invisible"
        >
          ← Back
        </button>
        {error && <p role="alert" className="pop-in text-sm text-danger">{error}</p>}
        {status && <p className="text-sm text-muted">{status}</p>}
        {onReview ? (
          <button
            type="button"
            onClick={() => submit()}
            disabled={busy}
            className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition-[background-color,opacity] duration-[var(--dur-ui)] hover:bg-brand/90 disabled:opacity-40"
          >
            {busy ? "Submitting…" : "Submit answers"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => go(step + 1)}
            className="rounded-xl bg-ink px-5 py-2.5 text-sm font-semibold text-bg transition-opacity duration-[var(--dur-ui)] hover:opacity-90"
          >
            {step === total - 1 ? "Review →" : "Next →"}
          </button>
        )}
      </footer>
    </section>
  );
}

/** Seconds left until the deadline (0 at the end), ticking each second; null with no deadline. */
function useCountdown(deadline: string | null): number | null {
  const end = deadline ? new Date(deadline).getTime() : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (end === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [end]);
  return end === null ? null : Math.max(0, Math.round((end - now) / 1000));
}

function clock(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** The start screen of a timed paper: the clock starts only when the student presses Start. */
export function StartPaper({ slug, assessmentId, minutes, closesAt }: { slug: string; assessmentId: string; minutes: number; closesAt: string | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    setError("");
    const res = await beginPaper(slug, assessmentId);
    if (!res.ok) setError(res.error ?? "Couldn't start. Please try again.");
    setBusy(false);
  };
  return (
    <div className="rounded-2xl border border-line bg-surface p-6 space-y-3">
      <h2 className="font-semibold">Ready when you are</h2>
      <p className="text-sm text-muted">
        You have {minutes} minutes from when you press Start{closesAt ? `, and it must be in by ${closesAt}` : ""}. You can submit once. If time runs out, what you&apos;ve written is sent.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        onClick={start}
        disabled={busy}
        className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand/90 active:scale-[0.97] disabled:opacity-40"
      >
        {busy ? "Starting…" : "Start"}
      </button>
    </div>
  );
}
