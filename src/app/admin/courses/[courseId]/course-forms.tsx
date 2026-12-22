"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, FormMessage, Input, Select } from "@/components/ui";
import { setCourseStatus, updateCourseDetails } from "../actions";
import { QUALIFICATIONS } from "../qualifications";

type Details = { title: string; summary: string; description: string; qualificationId: string; priceRupees: string; listing: string };
export type ListingOption = { value: string; label: string; group: string };

export function CourseDetailsForm({
  courseId,
  details,
  listings,
  free = false,
}: {
  courseId: string;
  details: Details;
  listings: ListingOption[];
  /** FREE_ENROLMENT is on: the price is kept but not charged or shown. */
  free?: boolean;
}) {
  const groups = [...new Set(listings.map((l) => l.group))];
  const [state, action, pending] = useActionState(updateCourseDetails.bind(null, courseId), null);
  return (
    <form
      // onSubmit keeps what was typed if saving fails.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4"
    >
      <Field label="Title">
        <Input name="title" maxLength={200} defaultValue={details.title} required />
      </Field>
      <Field label="Summary" hint="One or two sentences, shown on course cards">
        <Input name="summary" maxLength={300} defaultValue={details.summary} />
      </Field>
      <Field label="Description" hint="Shown on the course details page">
        <textarea
          id="description"
          name="description"
          rows={6}
          maxLength={5000}
          defaultValue={details.description}
          className="w-full resize-y rounded-xl border border-line bg-bg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Qualification">
          <Select name="qualificationId" defaultValue={details.qualificationId}>
            <option value="">None</option>
            {QUALIFICATIONS.map((q) => (
              <option key={q.id} value={q.id}>
                {q.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Subject page" hint="Its Enrol button opens this course">
          <Select name="listing" defaultValue={details.listing}>
            <option value="">Not linked</option>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {listings
                  .filter((l) => l.group === g)
                  .map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label="Price (₹)" hint={free ? "Not shown or charged while enrolment is free (FREE_ENROLMENT)" : "Leave blank for free"}>
          <Input name="price" type="number" min={0} step={1} inputMode="numeric" defaultValue={details.priceRupees} />
        </Field>
      </div>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save details"}
      </Button>
    </form>
  );
}

export function CourseStatusButton({ courseId, status }: { courseId: string; status: string }) {
  const router = useRouter();
  const [isPending, startPending] = useTransition();
  const [error, setError] = useState("");
  const published = status === "published";

  const toggle = () => {
    const next = published ? "draft" : "published";
    const msg = published
      ? "Move this course back to draft? Students won't see it on their dashboard any more (enrolled students keep access)."
      : "Publish this course? Students will see it on their dashboard and can open its details page.";
    if (!confirm(msg)) return;
    setError("");
    startPending(async () => {
      const res = await setCourseStatus(courseId, next);
      if (!res.ok) setError(res.error);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={toggle}
        disabled={isPending}
        className={`rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${
          published ? "bg-line text-muted hover:bg-line/70" : "bg-brand text-white hover:bg-brand/90"
        }`}
      >
        {isPending ? "Saving…" : published ? "Unpublish" : "Publish course"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
