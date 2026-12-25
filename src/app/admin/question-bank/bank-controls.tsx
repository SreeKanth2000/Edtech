"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { PAPER_KINDS, type PaperKind } from "@/db/schema";
import { PAPER_KIND_LABEL } from "@/lib/bank/names";
import { setPaperKind, updateQuestionBank } from "./actions";

export function UpdateBankButtons({ running }: { running: boolean }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const go = (all: boolean) =>
    start(async () => {
      const r = await updateQuestionBank(all);
      setNote(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
      router.refresh();
    });
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={pending || running} onClick={() => go(true)}>
          Re-read every paper
        </Button>
        <Button disabled={pending || running} onClick={() => go(false)}>
          {pending ? "Starting…" : running ? "Updating…" : "Update question bank"}
        </Button>
      </div>
      {note && (
        <p role="status" className={`rise-in max-w-sm text-right text-sm ${note.ok ? "text-muted" : "text-red-600"}`}>
          {note.text}
        </p>
      )}
    </div>
  );
}

/** While a run is going, refresh the page every few seconds so the counts move. */
export function AutoRefresh({ active }: { active: boolean }) {
  const router = useRouter();
  const [, start] = useTransition();
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => start(() => router.refresh()), 4000);
    return () => window.clearInterval(id);
  }, [active, router]);
  return null;
}

export function PaperKindSelect({ resourceId, kind, label }: { resourceId: string; kind: PaperKind | null; label: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <select
      aria-label={`Paper type of ${label}`}
      defaultValue={kind ?? ""}
      disabled={pending}
      onChange={(e) =>
        start(async () => {
          await setPaperKind(resourceId, e.target.value as PaperKind | "");
          router.refresh();
        })
      }
      className="rounded-lg border border-line bg-surface px-2 py-1 text-sm disabled:opacity-50"
    >
      <option value="">Not a paper</option>
      {PAPER_KINDS.map((k) => (
        <option key={k} value={k}>
          {PAPER_KIND_LABEL[k]}
        </option>
      ))}
    </select>
  );
}
