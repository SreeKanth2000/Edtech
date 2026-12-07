"use client";

import { useState, useTransition } from "react";
import { createBatch, deleteBatch, setMember } from "./actions";

type Batch = { id: string; name: string; members: string[] };
const input = "rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand";

export function BatchManager({ courseId, batches, students }: { courseId: string; batches: Batch[]; students: { id: string; name: string }[] }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    setError("");
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error ?? "Something went wrong.");
      else after?.();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Grade 11 – Morning" className={`w-64 ${input}`} />
        <button
          onClick={() => run(() => createBatch(courseId, name), () => setName(""))}
          disabled={isPending || !name.trim()}
          className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-40 hover:bg-brand/90 transition"
        >
          Create batch
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      {batches.length === 0 ? (
        <p className="text-sm text-muted">No batches yet. Assessments go to every enrolled student unless you pick a batch.</p>
      ) : students.length === 0 ? (
        <p className="text-sm text-muted">No students are enrolled in this course yet.</p>
      ) : (
        <div className="rounded-2xl border border-line bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-line/30">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Student</th>
                {batches.map((b) => (
                  <th key={b.id} className="px-5 py-3 text-left font-semibold">
                    {b.name}
                    <button
                      onClick={() => confirm(`Delete batch "${b.name}"?`) && run(() => deleteBatch(courseId, b.id))}
                      className="ml-2 text-xs font-normal text-red-600 hover:underline"
                    >
                      delete
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-line/20">
                  <td className="px-5 py-3 font-medium">{s.name}</td>
                  {batches.map((b) => (
                    <td key={b.id} className="px-5 py-3">
                      <input
                        type="checkbox"
                        aria-label={`${s.name} in ${b.name}`}
                        defaultChecked={b.members.includes(s.id)}
                        disabled={isPending}
                        onChange={(e) => run(() => setMember(courseId, b.id, s.id, e.target.checked))}
                        className="rounded"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
