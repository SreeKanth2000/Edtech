"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { finishUpload, startUpload } from "./actions";
import { runProcessing } from "./process-loop";

const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";
const ACCEPT = "application/pdf,image/png,image/jpeg,image/webp";
const MAX_BYTES = 100 * 1024 * 1024;

/** PUTs the file straight to the signed URL, reporting progress. */
function putFile(url: string, file: File, onProgress: (pct: number) => void) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

export function UploadForm({ gradeOptions, storageReady }: { gradeOptions: string[]; storageReady: boolean }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("Economics");
  const [grade, setGrade] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const pick = (f: File | null) => {
    setFile(f);
    if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  };

  const submit = async () => {
    setError("");
    if (!file) return setError("Choose a file.");
    if (!ACCEPT.split(",").includes(file.type)) return setError("Upload a PDF or an image (PNG, JPEG or WebP).");
    if (file.size > MAX_BYTES) return setError("Files must be 100 MB or smaller.");
    if (!title.trim() || !subject.trim() || !grade.trim()) return setError("Fill in the title, subject and grade.");

    setBusy(true);
    try {
      setProgress("Preparing upload…");
      const start = await startUpload({ title, subject, grade, fileName: file.name, contentType: file.type, size: file.size });
      if (!start.ok) return setError(start.error);

      const uploaded = await putFile(start.uploadUrl, file, (pct) => setProgress(`Uploading… ${pct}%`));
      const finished = await finishUpload(start.id);
      if (!uploaded || !finished.ok) {
        router.refresh();
        return setError(finished.ok ? "The upload failed. Check the R2 bucket's CORS settings allow this site." : finished.error);
      }

      setTitle("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      router.refresh();

      setProgress("Extracting text…");
      const res = await runProcessing(start.id, (done, total) => {
        setProgress(total ? `Extracting text… page ${done} of ${total}` : "Extracting text…");
        router.refresh();
      });
      if (!res.ok) setError(res.error);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1 md:col-span-2">
        <label className="text-sm font-medium">File (PDF, PNG, JPEG or WebP, up to 100 MB)</label>
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          onChange={(e) => pick(e.target.files?.[0] ?? null)}
          disabled={busy}
          className={`w-full ${input}`}
        />
      </div>
      <div className="space-y-1 md:col-span-2">
        <label className="text-sm font-medium">Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} disabled={busy} className={`w-full ${input}`} />
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">Subject</label>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={100} disabled={busy} className={`w-full ${input}`} />
      </div>
      <div className="space-y-1">
        <label className="text-sm font-medium">Grade / level</label>
        <input
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          list="resource-grades"
          maxLength={100}
          placeholder="e.g. Cambridge IGCSE"
          disabled={busy}
          className={`w-full ${input}`}
        />
        <datalist id="resource-grades">
          {gradeOptions.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </div>
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <button
          onClick={submit}
          disabled={busy || !storageReady}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          {busy ? "Working…" : "Upload"}
        </button>
        {progress && <p className="text-sm text-muted">{progress}</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}
