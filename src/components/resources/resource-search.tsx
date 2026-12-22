"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { searchCourseResources } from "@/lib/resources/actions";
import type { ResourceHit } from "@/lib/resources/find";
import { CATEGORY, isCategory } from "@/lib/resources/categories";
import { levelLabel } from "@/lib/resources/tag-options";

/*
 * A search icon that unfolds into a search field.
 *
 * Motion (transform, opacity and clip-path only, nothing re-lays out):
 *  - open: the icon stays put and the pill unrolls from it to the right with clip-path
 *    (--dur-panel, ease-out), the magnifier tips and settles (ease-pop), and
 *    the field fades in 60 ms behind the pill so the text never outruns it;
 *  - close: the same, reversed and quicker (--dur-ui), so it gets out of the way;
 *  - results rise in one after another (.rise-in, --i stagger).
 * Reduced motion: the global rule shortens all of it to an instant swap.
 */

function Snippet({ text }: { text: string }) {
  // \u0001 … \u0002 mark the matched words (set by the database, never HTML).
  const parts = text.split(/(\u0001[^\u0002]*\u0002)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("\u0001") ? (
          <mark key={i} className="rounded bg-accent/55 px-0.5 text-ink">
            {p.slice(1, -1)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function ResourceSearch({ courseId, showCourse = false, initialQuery = "" }: { courseId: string | null; showCourse?: boolean; initialQuery?: string }) {
  // Opened with a query (e.g. from the AI assistant's "not covered" card), it searches straight away.
  const [open, setOpen] = useState(Boolean(initialQuery));
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState<{ q: string; hits: ResourceHit[] } | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  // "/" opens search from anywhere on the page (unless typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || el?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => input.current?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Debounced search as you type.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = setTimeout(
      () =>
        start(async () => {
          const res = await searchCourseResources(courseId, q);
          if (!res.ok) return setError(res.error);
          setError("");
          setResult({ q, hits: res.hits });
        }),
      280,
    );
    return () => clearTimeout(timer);
  }, [query, courseId]);

  const show = () => {
    setOpen(true);
    requestAnimationFrame(() => input.current?.focus());
  };
  const close = () => {
    setOpen(false);
    setQuery("");
    setResult(null);
    setError("");
  };

  const q = query.trim();
  const visible = q.length >= 2 ? result : null;

  return (
    <div ref={root} className="w-full">
      <div>
        <div className="relative h-11 w-full max-w-md" data-open={open || undefined}>
          {/* The pill: clipped down to the icon's circle when closed. */}
          <div
            aria-hidden
            className={`absolute inset-0 rounded-full border bg-surface transition-[clip-path,border-color,box-shadow] ease-out motion-reduce:transition-none ${
              open
                ? "border-brand [clip-path:inset(0_0_0_0_round_999px)] shadow-[0_0_0_4px_color-mix(in_oklab,var(--brand)_18%,transparent),0_10px_28px_-14px_color-mix(in_oklab,var(--brand)_70%,transparent)] duration-[var(--dur-panel)]"
                : "border-line [clip-path:inset(0_calc(100%-2.75rem)_0_0_round_999px)] duration-[var(--dur-ui)]"
            }`}
          />
          <button
            type="button"
            onClick={open ? () => input.current?.focus() : show}
            aria-label={open ? "Search" : "Search resources"}
            aria-expanded={open}
            aria-controls="resource-search-field"
            title={open ? undefined : "Search resources ( / )"}
            className="absolute top-0 left-0 z-10 grid size-11 place-items-center rounded-full text-ink transition-[color,scale] duration-[var(--dur-ui)] ease-out hover:text-brand-strong active:scale-90"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden
              className={`size-5 transition-transform duration-[var(--dur-panel)] ease-pop ${open ? "-rotate-12 scale-110" : "rotate-0 scale-100"} ${pending ? "animate-pulse" : ""}`}
            >
              <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="m15.5 15.5 4.5 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
          <input
            ref={input}
            id="resource-search-field"
            type="search"
            name="q"
            value={query}
            tabIndex={open ? 0 : -1}
            onChange={(e) => {
              setQuery(e.target.value);
              if (e.target.value.trim().length < 2) setResult(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                if (query) {
                  setQuery("");
                  setResult(null);
                } else close();
              }
            }}
            placeholder={courseId ? "Search this course's resources" : "Search every course's resources"}
            aria-label="Search resources"
            autoComplete="off"
            className={`absolute inset-y-0 left-11 right-11 bg-transparent text-[15px] text-ink placeholder:text-muted focus:outline-none [&::-webkit-search-cancel-button]:hidden ${
              open ? "translate-x-0 opacity-100 transition-[opacity,translate] delay-[60ms] duration-[var(--dur-panel)] ease-out" : "pointer-events-none -translate-x-2 opacity-0 transition-[opacity,translate] duration-[120ms] ease-out"
            }`}
          />
          <button
            type="button"
            onClick={close}
            tabIndex={open ? 0 : -1}
            aria-label="Close search"
            className={`absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted transition-[opacity,scale,background-color,color] ease-pop hover:bg-line hover:text-ink ${
              open ? "scale-100 opacity-100 delay-100 duration-[var(--dur-panel)]" : "pointer-events-none scale-50 opacity-0 duration-[120ms]"
            }`}
          >
            <svg viewBox="0 0 24 24" aria-hidden className="size-4">
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <div aria-live="polite" className="mt-3">
        {error && <p role="alert" className="pop-in rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">{error}</p>}
        {open && pending && !visible && (
          <ul className="space-y-2" aria-hidden>
            {[0, 1, 2].map((i) => (
              <li key={i} className="skeleton relative h-20 overflow-hidden rounded-2xl bg-line/50" />
            ))}
          </ul>
        )}
        {open && visible && (
          <section key={visible.q} className={`transition-opacity duration-[var(--dur-ui)] ${pending ? "opacity-60" : "opacity-100"}`}>
            <p className="mb-2 text-sm text-muted">
              {visible.hits.length
                ? `${visible.hits.length === 30 ? "30+" : visible.hits.length} ${visible.hits.length === 1 ? "page mentions" : "pages mention"} “${visible.q}”`
                : `No ready resources mention “${visible.q}”.`}
            </p>
            <ul className="space-y-2">
              {visible.hits.map((h, i) => (
                <li key={`${h.resourceId}:${h.page}`} className="rise-in" style={{ "--i": Math.min(i, 10) } as React.CSSProperties}>
                  <a
                    href={`/api/resources/${h.resourceId}?page=${h.page}`}
                    target="_blank"
                    rel="noopener"
                    className="lift group block rounded-2xl border border-line bg-surface px-4 py-3 transition-colors hover:border-brand-strong/40"
                  >
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-medium">
                        {h.title} <span className="font-normal text-muted">· {h.pageLabel}</span>
                        {isCategory(h.category) && h.category !== "other" && (
                          <span className={`ml-2 rounded-full px-2 py-0.5 align-middle text-[11px] font-semibold ${CATEGORY[h.category].cls}`}>{CATEGORY[h.category].label}</span>
                        )}
                        {h.level && <span className="ml-1 rounded-full bg-ink/5 px-2 py-0.5 align-middle text-[11px] font-semibold">{levelLabel(h.level)}</span>}
                      </span>
                      {showCourse && <span className="text-xs text-muted">{h.courseTitle}</span>}
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-muted">
                      <Snippet text={h.snippet} />
                    </span>
                    <span className="mt-1.5 inline-block text-xs font-semibold text-brand-strong transition-transform duration-[var(--dur-ui)] ease-out group-hover:translate-x-0.5">
                      Open {h.kind === "pdf" ? `at ${h.pageLabel}` : "file"} →
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
