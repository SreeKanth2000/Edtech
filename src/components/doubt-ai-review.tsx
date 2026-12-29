"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retryDoubtAi, reviewDoubtAi } from "@/app/teach/actions";

const btn =
  "rounded-lg px-3 py-1.5 text-xs font-semibold transition-[background-color,color,scale] duration-[var(--dur-ui)] ease-out active:scale-95 disabled:opacity-50";

/**
 * The teacher's check of an AI answer: approve it as it is, or correct the
 * wording and approve. Replying in your own words uses the reply box below.
 */
export function DoubtAiReview({ doubtId, answer, approved }: { doubtId: string; answer: string; approved: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(answer);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const run = (corrected?: string) =>
    start(async () => {
      setError("");
      const res = await reviewDoubtAi(doubtId, corrected);
      if (!res.ok) return setError(res.error);
      setEditing(false);
      router.refresh();
    });

  if (editing) {
    return (
      <div className="pop-in mt-3 space-y-2">
        <label className="block text-xs font-semibold text-muted">
          Corrected answer
          <textarea
            className="mt-1 min-h-32 w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-[border-color,box-shadow] duration-[var(--dur-ui)] focus:border-brand focus:ring-2 focus:ring-brand/20"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={8000}
          />
        </label>
        {error && <p role="alert" className="pop-in text-xs text-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${btn} bg-brand-strong text-brand-ink hover:bg-brand`} disabled={pending} onClick={() => run(text)}>
            {pending ? "Saving…" : "Save and approve"}
          </button>
          <button type="button" className={`${btn} text-muted hover:bg-line hover:text-ink`} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {!approved && (
        <button type="button" className={`${btn} bg-brand-strong text-brand-ink hover:bg-brand`} disabled={pending} onClick={() => run()}>
          {pending ? "Approving…" : "Approve"}
        </button>
      )}
      <button
        type="button"
        className={`${btn} text-brand-strong hover:bg-brand/10`}
        onClick={() => {
          setText(answer);
          setEditing(true);
        }}
      >
        {approved ? "Edit answer" : "Edit and approve"}
      </button>
      {error && <p role="alert" className="pop-in text-xs text-danger">{error}</p>}
    </div>
  );
}

/** "Ask AI again" on a doubt the AI couldn't answer. */
export function DoubtAiRetry({ doubtId }: { doubtId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        className={`${btn} text-brand-strong hover:bg-brand/10`}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError("");
            const res = await retryDoubtAi(doubtId);
            if (!res.ok) return setError(res.error);
            router.refresh();
          })
        }
      >
        {pending ? "Asking…" : "Ask AI again"}
      </button>
      {error && <p role="alert" className="pop-in text-xs text-danger">{error}</p>}
    </>
  );
}

/** Refreshes the page every few seconds while an AI answer is being written (for up to two minutes). */
export function RefreshWhileAiWorks() {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = window.setInterval(() => {
      if (++n > 30) return window.clearInterval(id);
      router.refresh();
    }, 4000);
    return () => window.clearInterval(id);
  }, [router]);
  return null;
}
