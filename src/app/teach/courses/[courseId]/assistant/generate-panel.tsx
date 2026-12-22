"use client";

import { useState } from "react";

/**
 * "Generate with AI": a button that unfolds the generator under the page
 * header (grid rows 0fr → 1fr, so the height animates without measuring).
 */
export function GeneratePanel({ defaultOpen = false, label = "Generate with AI", children }: { defaultOpen?: boolean; label?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="mb-8">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="group inline-flex h-11 items-center gap-2 rounded-xl bg-brand-strong px-4 text-sm font-semibold text-brand-ink shadow-[0_6px_16px_-8px_rgb(26_95_214/0.7)] transition-[translate,box-shadow] duration-[var(--dur-ui)] ease-out hover:-translate-y-px active:translate-y-px"
      >
        <svg aria-hidden viewBox="0 0 20 20" className={`size-4 transition-transform duration-[var(--dur-panel)] ease-pop ${open ? "rotate-45" : "group-hover:rotate-12"}`} fill="currentColor">
          <path d="M10 1.5l1.9 5.2 5.6.3-4.4 3.5 1.5 5.4L10 12.8l-4.6 3.1 1.5-5.4-4.4-3.5 5.6-.3z" />
        </svg>
        {open ? "Close" : label}
      </button>
      <div
        className={`grid transition-[grid-template-rows,opacity] duration-[var(--dur-panel)] ease-out ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
        inert={!open}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="mt-4 rounded-2xl border border-line bg-surface p-5 shadow-[0_18px_40px_-30px_rgb(27_35_64/0.45)]">{children}</div>
        </div>
      </div>
    </div>
  );
}
