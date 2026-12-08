"use client";

import { useRef, useState } from "react";
import {
  ANSWER_FILE_ACCEPT,
  ANSWER_FILE_MAX_BYTES,
  ANSWER_FILE_MAX_COUNT,
  ANSWER_FILE_TYPES,
  answerFileType,
  safeFileName,
} from "@/lib/answer-files";
import { createClient } from "@/lib/supabase/client";
import { submitAssessment } from "./actions";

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
  studentId,
  questions,
}: {
  slug: string;
  assessmentId: string;
  studentId: string;
  questions: PaperQuestion[];
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const unanswered = questions.filter((q) => !answers[q.id]?.trim()).length;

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

  const submit = async () => {
    const note = files.length === 0 && unanswered > 0 ? `${unanswered} question${unanswered === 1 ? " is" : "s are"} unanswered. ` : "";
    if (!confirm(`${note}Submit your answers? You can only submit once.`)) return;
    setError("");
    setBusy(true);
    try {
      // Handwritten pages go to the student's own folder in the private bucket first.
      const uploadId = crypto.randomUUID();
      const uploaded: { name: string; path: string }[] = [];
      const supabase = createClient();
      for (const [i, file] of files.entries()) {
        setStatus(`Uploading page ${i + 1} of ${files.length}…`);
        const path = `${studentId}/tests/${uploadId}/${i + 1}-${safeFileName(file.name)}`;
        const { error: upErr } = await supabase.storage.from("submissions").upload(path, file, { contentType: answerFileType(file) });
        if (upErr) return setError(`"${file.name}" couldn't be uploaded. Please try again.`);
        uploaded.push({ name: file.name, path });
      }

      setStatus("Submitting…");
      const res = await submitAssessment(slug, assessmentId, answers, { uploadId, files: uploaded });
      if (!res.ok) return setError(res.error);
      if (res.warning) alert(res.warning);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setStatus("");
    }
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
          onClick={submit}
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
