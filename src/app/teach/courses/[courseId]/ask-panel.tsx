"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Ask: a side panel on the course page. Slides in from the right (a sheet
 * from the bottom on phones); Escape, the close button or the backdrop
 * closes it. Opens by itself when an answer was just written (?ask=).
 */
export function AskPanel({ defaultOpen, ai = true, children }: { defaultOpen: boolean; ai?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const [mounted, setMounted] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLElement>("textarea, input, button")?.focus({ preventScroll: true });
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    opener.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-expanded={open}
        aria-controls="ask-panel"
        onClick={() => setOpen(true)}
        className="group mt-2 inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-semibold transition-[translate,border-color] duration-[var(--dur-ui)] ease-out hover:-translate-y-px hover:border-brand-strong/40"
      >
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 text-brand-strong transition-transform duration-[var(--dur-ui)] ease-pop group-hover:-rotate-12" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 4.5h12v8.5H9l-3.5 3v-3H4z" />
          <path d="M8.3 7.4a1.8 1.8 0 113 1.4c-.6.4-1.3.7-1.3 1.6M10 12h.01" />
        </svg>
        Ask
      </button>
      {mounted &&
        createPortal(
          <div className={`fixed inset-0 z-50 ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
            <div
              onClick={close}
              className={`absolute inset-0 bg-ink/25 backdrop-blur-[2px] transition-opacity duration-[var(--dur-panel)] ease-out ${open ? "opacity-100" : "opacity-0"}`}
            />
            <div
              id="ask-panel"
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-label="Ask about the course material"
              inert={!open}
              className={`absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-3xl bg-bg shadow-[0_-20px_60px_-30px_rgb(27_35_64/0.6)] transition-[translate] duration-[var(--dur-panel)] ease-pop sm:inset-y-0 sm:right-0 sm:left-auto sm:max-h-none sm:w-[460px] sm:rounded-none sm:rounded-l-3xl ${
                open ? "translate-y-0 sm:translate-x-0" : "translate-y-full sm:translate-x-full sm:translate-y-0"
              }`}
            >
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div>
                  <h2 className="font-semibold">Ask</h2>
                  <p className="text-xs text-muted">{ai ? "Answers come only from this course's resources, with sources." : "Finds the passages in this course's files that match your question, with file and page. No AI."}</p>
                </div>
                <button type="button" onClick={close} aria-label="Close" className="grid size-9 place-items-center rounded-full text-muted transition-colors hover:bg-line/60 hover:text-ink">
                  <svg aria-hidden viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                    <path d="M5 5l10 10M15 5L5 15" />
                  </svg>
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
