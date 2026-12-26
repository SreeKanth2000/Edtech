"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createMyBatch, moveMyStudent } from "./actions";

/** A student's batch, changeable to any of the teacher's batches in that course. */
export function BatchSelect({
  courseId,
  studentId,
  studentName,
  batchId,
  batches,
}: {
  courseId: string;
  studentId: string;
  studentName: string;
  batchId: string;
  batches: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(batchId);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (batches.length < 2) return <span>{batches.find((b) => b.id === batchId)?.name ?? "—"}</span>;
  return (
    <span className="inline-flex flex-col gap-1">
      <select
        aria-label={`Batch for ${studentName}`}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          const prev = value;
          setValue(next);
          setError("");
          start(async () => {
            const res = await moveMyStudent(courseId, studentId, next);
            if (!res.ok) {
              setValue(prev);
              setError(res.error);
            } else router.refresh();
          });
        }}
        className="max-w-[16rem] rounded-lg border border-line bg-surface px-2 py-1 text-xs transition-opacity disabled:opacity-60"
      >
        {batches.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="pop-in text-[11px] text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}

/** Opens the next batch of a course for this teacher; its name comes from the course. */
export function NewBatchButton({ courseId, courseTitle }: { courseId: string; courseTitle: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await createMyBatch(courseId);
            setMsg(res.ok ? { ok: true, text: `Opened ${res.name}. New students join it.` } : { ok: false, text: res.error });
            if (res.ok) router.refresh();
          })
        }
        className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold transition-[background-color,border-color,scale] duration-[var(--dur-ui)] ease-out hover:border-brand-strong/40 active:scale-95 disabled:opacity-60"
      >
        {pending ? "Opening…" : `New batch in ${courseTitle}`}
      </button>
      {msg && (
        <span role="status" className={`pop-in text-xs ${msg.ok ? "text-success" : "text-red-600"}`}>
          {msg.text}
        </span>
      )}
    </span>
  );
}
