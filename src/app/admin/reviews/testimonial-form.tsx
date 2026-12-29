"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteTestimonialAction,
  saveTestimonialAction,
  setTestimonialShownAction,
} from "./actions";

export type TestimonialRow = {
  id: string;
  name: string;
  courseLabel: string;
  detail: string | null;
  rating: number;
  body: string;
  shown: boolean;
};

const MAX = 500;
const field =
  "mt-1 w-full rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink transition-[border-color,box-shadow] duration-[var(--dur-ui)] focus:border-brand focus:ring-2 focus:ring-brand/25 focus:outline-none";
const btn =
  "rounded-lg px-3 py-1.5 text-sm font-semibold transition-[background-color,opacity] duration-[var(--dur-ui)] disabled:opacity-40";

/** Add or edit a past student's testimonial. `courses` suggests names from the catalogue. */
export function TestimonialForm({
  courses,
  editing,
  onDone,
}: {
  courses: string[];
  editing?: TestimonialRow;
  onDone?: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [rating, setRating] = useState(editing?.rating ?? 5);
  const [body, setBody] = useState(editing?.body ?? "");
  const listId = editing ? `courses-${editing.id}` : "courses-new";

  function submit(form: HTMLFormElement) {
    const d = new FormData(form);
    start(async () => {
      setError("");
      setSaved(false);
      const res = await saveTestimonialAction(
        {
          name: String(d.get("name") ?? ""),
          courseLabel: String(d.get("courseLabel") ?? ""),
          detail: String(d.get("detail") ?? ""),
          rating,
          body,
          consent: d.get("consent") === "on",
        },
        editing?.id,
      );
      if (!res.ok) return setError(res.error);
      if (!editing) {
        form.reset();
        setBody("");
        setRating(5);
      }
      setSaved(true);
      router.refresh();
      onDone?.();
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
      className="grid gap-4 sm:grid-cols-2"
    >
      <label className="text-sm font-semibold">
        First name
        <input
          name="name"
          required
          maxLength={40}
          defaultValue={editing?.name}
          placeholder="As they want it shown"
          className={field}
        />
      </label>
      <label className="text-sm font-semibold">
        What they studied
        <input
          name="courseLabel"
          required
          maxLength={80}
          list={listId}
          defaultValue={editing?.courseLabel}
          placeholder="e.g. IB Economics HL"
          className={field}
        />
        <datalist id={listId}>
          {courses.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <label className="text-sm font-semibold">
        Result or year{" "}
        <span className="font-normal text-muted">(optional)</span>
        <input
          name="detail"
          maxLength={80}
          defaultValue={editing?.detail ?? ""}
          placeholder="e.g. Grade 7, May 2025"
          className={field}
        />
      </label>
      <fieldset className="text-sm font-semibold">
        <legend>Rating</legend>
        <div
          className="mt-1 flex items-center gap-1"
          role="radiogroup"
          aria-label="Rating out of 5"
        >
          {[1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={rating === v}
              onClick={() => setRating(v)}
              className="rounded-md px-1.5 py-1 text-xs font-semibold tabular-nums text-muted transition-[background-color,color] duration-[var(--dur-ui)] hover:bg-line aria-checked:bg-accent aria-checked:text-ink"
            >
              {v}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="text-sm font-semibold sm:col-span-2">
        Their words
        <textarea
          name="body"
          required
          rows={4}
          maxLength={MAX}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Paste exactly what the student said or wrote"
          className={field}
        />
        <span className="mt-1 block text-right text-xs font-normal text-muted tabular-nums">
          {body.length} / {MAX}
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input
          type="checkbox"
          name="consent"
          required
          defaultChecked={Boolean(editing)}
          className="mt-0.5 size-4 accent-[var(--brand)]"
        />
        <span>
          This is a real past student, these are their own words, and they
          agreed to have them shown on the website.
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className={`${btn} bg-brand-strong text-brand-ink hover:bg-brand`}
        >
          {pending
            ? "Saving…"
            : editing
              ? "Save changes"
              : "Add to the website"}
        </button>
        {editing && onDone && (
          <button
            type="button"
            onClick={onDone}
            className={`${btn} text-muted hover:bg-line hover:text-ink`}
          >
            Cancel
          </button>
        )}
        {saved && !editing && (
          <p className="pop-in text-sm text-success">
            Added. It&apos;s on the homepage now.
          </p>
        )}
        {error && (
          <p role="alert" className="pop-in text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

/** One testimonial in the admin list: show/hide, edit, delete. */
export function TestimonialItem({
  row,
  courses,
}: {
  row: TestimonialRow;
  courses: string[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError("");
      const res = await fn();
      if (!res.ok) return setError(res.error ?? "Something went wrong.");
      router.refresh();
    });

  if (editing)
    return (
      <TestimonialForm
        courses={courses}
        editing={row}
        onDone={() => setEditing(false)}
      />
    );
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-2 text-sm">
        <span className="font-semibold">{row.name}</span>
        <span className="text-muted">· {row.courseLabel}</span>
        {row.detail && <span className="text-muted">· {row.detail}</span>}
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${row.shown ? "bg-mint/25 text-ink" : "bg-line text-muted"}`}
        >
          {row.shown ? "On the website" : "Hidden"}
        </span>
      </p>
      <p className="mt-2 text-sm text-muted tabular-nums">{row.rating} / 5</p>
      <p className="mt-1 text-sm whitespace-pre-wrap">{row.body}</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => setEditing(true)}
          className={`${btn} text-ink hover:bg-line`}
        >
          Edit
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(() => setTestimonialShownAction(row.id, !row.shown))
          }
          className={`${btn} text-ink hover:bg-line`}
        >
          {row.shown ? "Hide from the website" : "Show on the website"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (
              confirm(`Delete ${row.name}'s testimonial? This can't be undone.`)
            )
              run(() => deleteTestimonialAction(row.id));
          }}
          className={`${btn} text-danger hover:bg-danger/10`}
        >
          Delete
        </button>
        {error && (
          <p role="alert" className="pop-in text-xs text-danger">
            {error}
          </p>
        )}
      </div>
    </>
  );
}
