"use client";

import { useEffect, useState } from "react";
import Link from "@/components/app-link";

/**
 * "You're enrolled" banner after joining a course. Shown once: the
 * ?enrolled= parameter is dropped from the address so a refresh doesn't repeat it.
 */
export function EnrolledNotice({ title, slug }: { title: string; slug: string }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    // Address only: a router navigation would re-render the page without the banner.
    window.history.replaceState(null, "", window.location.pathname);
  }, []);
  if (!open) return null;
  return (
    <div role="status" className="pop-in mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-success/40 bg-success/10 px-4 py-3">
      <span aria-hidden className="grid size-8 place-items-center rounded-full bg-success text-white">
        <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 10.5l3.2 3.2L15 7" />
        </svg>
      </span>
      <p className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">You&apos;re enrolled in {title}.</span>{" "}
        <span className="text-muted">You&apos;ve joined a batch with a teacher. It&apos;s in your courses below.</span>
      </p>
      <Link href={`/learn/courses/${slug}`} className="text-sm font-semibold text-brand-strong hover:underline">
        Start learning <span aria-hidden>→</span>
      </Link>
      <button type="button" onClick={() => setOpen(false)} aria-label="Dismiss" className="text-muted hover:text-ink">
        ×
      </button>
    </div>
  );
}
