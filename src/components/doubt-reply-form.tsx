"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { followUpDoubt } from "@/app/learn/doubts/actions";
import { replyToDoubt, setDoubtStatus } from "@/app/teach/actions";
import { DOUBT_FILE_ACCEPT, DOUBT_FILE_MAX_BYTES, DOUBT_FILE_MAX_COUNT, DOUBT_FILE_TYPES, doubtFileType } from "@/lib/doubt-files";
import { uploadFiles, type UploadedFiles } from "@/lib/upload-client";

const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

/**
 * Writes the next message in a doubt thread. Students send follow-ups (which
 * put the doubt back to Waiting); the assigned teacher replies, and can mark
 * the doubt Answered or Closed with or without a message.
 */
export function DoubtReplyForm({
  doubtId,
  as,
  status,
}: {
  doubtId: string;
  as: "student" | "teacher";
  status: "open" | "answered" | "closed";
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(as === "teacher" && status === "open");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const pick = (list: FileList | null) => {
    setError("");
    const picked = Array.from(list ?? []);
    const reset = () => {
      if (fileRef.current) fileRef.current.value = "";
      setFiles([]);
    };
    if (picked.length > DOUBT_FILE_MAX_COUNT) return setError(`Attach up to ${DOUBT_FILE_MAX_COUNT} files.`), reset();
    const bad = picked.find((f) => !DOUBT_FILE_TYPES[doubtFileType(f)]);
    if (bad) return setError(`"${bad.name}" isn't an image (JPEG, PNG, WebP), PDF or Word (.docx) file.`), reset();
    const big = picked.find((f) => f.size > DOUBT_FILE_MAX_BYTES);
    if (big) return setError(`"${big.name}" is larger than 10 MB.`), reset();
    setFiles(picked);
  };

  const send = async (close = false) => {
    setError("");
    if (!body.trim()) return setError(as === "teacher" ? "Write a reply." : "Write your follow-up.");
    setBusy(true);
    try {
      let uploaded: UploadedFiles = { uploadId: "", files: [] };
      if (files.length > 0) {
        try {
          uploaded = await uploadFiles(as === "teacher" ? "replies" : "doubts", files, doubtFileType, setNote);
        } catch (e) {
          return setError(e instanceof Error ? e.message : "Upload failed. Please try again.");
        }
      }
      setNote("Sending…");
      const payload = { doubtId, body, uploadId: uploaded.uploadId, files: uploaded.files };
      const res = as === "teacher" ? await replyToDoubt({ ...payload, close }) : await followUpDoubt(payload);
      if (!res.ok) return setError(res.error);
      setBody("");
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      setOpen(false);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setNote("");
    }
  };

  const mark = async (next: "answered" | "closed") => {
    setError("");
    setBusy(true);
    try {
      const res = await setDoubtStatus(doubtId, next);
      if (!res.ok) return setError(res.error);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (status === "closed" && as === "student") {
    return <p className="border-t border-line pt-3 text-sm text-muted">This doubt is closed. Ask a new one if you&apos;re still stuck.</p>;
  }

  const statusButtons =
    as === "teacher" ? (
      <>
        {status === "open" && (
          <button type="button" onClick={() => mark("answered")} disabled={busy} className="rounded-xl border border-line px-3 py-2 text-sm font-semibold hover:bg-line/40 disabled:opacity-40 transition">
            Mark answered
          </button>
        )}
        {status !== "closed" && (
          <button type="button" onClick={() => mark("closed")} disabled={busy} className="rounded-xl border border-line px-3 py-2 text-sm font-semibold hover:bg-line/40 disabled:opacity-40 transition">
            Close
          </button>
        )}
      </>
    ) : null;

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand/90 transition"
        >
          {as === "teacher" ? (status === "closed" ? "Reply anyway" : "Reply") : "Ask a follow-up"}
        </button>
        {statusButtons}
        {error && <p className="w-full text-sm text-danger">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3 border-t border-line pt-3">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        maxLength={as === "teacher" ? 4000 : 2000}
        placeholder={as === "teacher" ? "Write your answer…" : "Add a follow-up question…"}
        aria-label={as === "teacher" ? "Your reply" : "Your follow-up"}
        disabled={busy}
        className={`w-full resize-y ${input}`}
      />
      <div className="space-y-1">
        <label htmlFor={`files-${doubtId}`} className="text-sm font-medium">
          Attach an image or file (optional)
        </label>
        <input
          id={`files-${doubtId}`}
          ref={fileRef}
          type="file"
          multiple
          accept={DOUBT_FILE_ACCEPT}
          onChange={(e) => pick(e.target.files)}
          disabled={busy}
          className={`w-full ${input}`}
        />
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => send(false)}
          disabled={busy || !body.trim()}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand/90 disabled:opacity-40 transition"
        >
          {busy ? "Sending…" : as === "teacher" ? "Send answer" : "Send follow-up"}
        </button>
        {as === "teacher" && (
          <button
            type="button"
            onClick={() => send(true)}
            disabled={busy || !body.trim()}
            className="rounded-xl border border-line px-3 py-2 text-sm font-semibold hover:bg-line/40 disabled:opacity-40 transition"
          >
            Send and close
          </button>
        )}
        {statusButtons}
        <button type="button" onClick={() => setOpen(false)} disabled={busy} className="px-2 py-2 text-sm text-muted hover:text-ink">
          Cancel
        </button>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
    </div>
  );
}
