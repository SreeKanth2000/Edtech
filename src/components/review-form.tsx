"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitReview } from "@/app/learn/reviews/actions";

const MAX = 500;

/** Stars (1–5), a short text and the photo opt-in for one course. */
export function ReviewForm({
  courseId,
  label,
  initial,
}: {
  courseId: string;
  label: string;
  initial: { rating: number; body: string; showPhoto: boolean } | null;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState(initial?.body ?? "");
  const [showPhoto, setShowPhoto] = useState(initial?.showPhoto ?? false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const shown = hover || rating;

  const send = () =>
    start(async () => {
      setError("");
      if (!rating) return setError("Choose from 1 to 5 stars.");
      const res = await submitReview({ courseId, rating, body, showPhoto });
      if (!res.ok) return setError(res.error);
      setSent(true);
      router.refresh();
    });

  if (sent) return <p className="pop-in text-sm text-success">Thanks! Your review of {label} goes live once an admin has checked it.</p>;

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label={`Your rating for ${label}`} className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            className="grid size-9 place-items-center rounded-lg text-2xl leading-none transition-[scale,color] duration-[var(--dur-ui)] hover:scale-110"
          >
            <span aria-hidden className={n <= shown ? "text-accent" : "text-line"}>
              ★
            </span>
          </button>
        ))}
      </div>
      <label className="block text-sm">
        <span className="font-semibold">What did you like, and what helped you most?</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, MAX))}
          rows={3}
          className="mt-1 w-full resize-y rounded-xl border border-line bg-bg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
        <span className="mt-0.5 block text-right text-xs text-muted tabular-nums">
          {body.length}/{MAX}
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm text-muted">
        <input type="checkbox" checked={showPhoto} onChange={(e) => setShowPhoto(e.target.checked)} className="mt-0.5" />
        Show my profile picture beside my review (only your first name and course are shown otherwise).
      </label>
      {error && <p role="alert" className="pop-in text-sm text-danger">{error}</p>}
      <button
        type="button"
        onClick={send}
        disabled={pending}
        className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-[background-color,opacity] duration-[var(--dur-ui)] hover:bg-brand/90 disabled:opacity-40"
      >
        {pending ? "Sending…" : initial ? "Update review" : "Send review"}
      </button>
    </div>
  );
}
