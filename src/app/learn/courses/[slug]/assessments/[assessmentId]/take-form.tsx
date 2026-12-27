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

  return (
    <div className="space-y-4">
      {left !== null && (
        <p
          role="timer"
          aria-live="off"
          className={`sticky top-2 z-10 ml-auto w-fit rounded-full border px-4 py-1.5 text-sm font-semibold tabular-nums shadow-sm ${
            left <= 60 ? "border-red-300 bg-red-50 text-red-700" : "border-line bg-surface"
          }`}
        >
          {left === 0 ? "Time's up: sending…" : `Time left ${clock(left)}`}
        </p>
      )}
      {questions.map((q, i) => (
        <div key={q.id} className="rounded-2xl border border-line bg-surface p-5 space-y-3">
          <QuestionHead n={i + 1} prompt={q.prompt} marks={q.marks} />
          {q.type === "short_answer" ? (
            <textarea
              value={answers[q.id] ?? ""}
              onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
              rows={3}
              placeholder="Type your answer, or write it on paper and upload a photo below."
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

      <div className="rounded-2xl border border-line bg-surface p-5 space-y-2">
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

      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => submit()}
          disabled={busy}
          className="rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {busy ? "Submitting…" : "Submit answers"}
        </button>
        {status && <p className="text-sm text-muted">{status}</p>}
      </div>
    </div>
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
