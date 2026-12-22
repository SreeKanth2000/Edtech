"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { MarketingButton } from "@/components/marketing/button";
import { EnrolOffering } from "./enrol-offering";
import { DUR, EASE, gsap, prefersReducedMotion, STAGGER } from "@/lib/motion";
import type { ExamBoard, Offering } from "@/lib/programmes";

const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);

/**
 * The part of a subject page that depends on the chosen board and level.
 * Both live in the URL (?board=cambridge&level=as) and change without a
 * server round trip: tabs and the level switch update history in place.
 */
export function SubjectDetail({
  offerings,
  boards,
  accent,
  signupHref,
  free,
}: {
  offerings: Offering[];
  boards: ExamBoard[];
  accent: string;
  signupHref: string;
  /** FREE_ENROLMENT: show "Free" and enrol in one click instead of prices. */
  free: boolean;
}) {
  const params = useSearchParams();
  const boardKey = (b: ExamBoard) => (b.id === "cie" ? "cambridge" : b.id);
  const fromUrl = boards.find((b) => boardKey(b) === params.get("board")) ?? boards[0];
  const [boardId, setBoardId] = useState(fromUrl.id);
  const offering = offerings.find((o) => o.boardId === boardId) ?? offerings[0];
  const levelFromUrl = offering.levels.find((l) => l.key === params.get("level"));
  const [levelKey, setLevelKey] = useState(levelFromUrl?.key ?? offering.levels[offering.levels.length - 1].key);
  const level = offering.levels.find((l) => l.key === levelKey) ?? offering.levels[offering.levels.length - 1];
  const board = boards.find((b) => b.id === boardId)!;
  const content = useRef<HTMLDivElement>(null);

  // Keep the URL in step (no navigation, no scroll).
  useEffect(() => {
    const url = new URL(window.location.href);
    if (boards.length > 1) url.searchParams.set("board", boardKey(board));
    if (offering.levels.length > 1) url.searchParams.set("level", level.key);
    else url.searchParams.delete("level");
    window.history.replaceState(window.history.state, "", url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, level.key]);

  // Switching board or level: the details below hand over (quick out, staggered in).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (prefersReducedMotion() || !content.current) return;
    gsap.fromTo(
      content.current.querySelectorAll("[data-swap]"),
      { opacity: 0, y: 10 },
      { opacity: 1, y: 0, duration: DUR.panel, ease: EASE.out, stagger: STAGGER.item, overwrite: true },
    );
  }, [boardId, level.key]);

  const pickBoard = (id: string) => {
    setBoardId(id);
    const next = offerings.find((o) => o.boardId === id)!;
    // Keep the "same" level when the new board has one at that position (AS ↔ IAS).
    const i = offering.levels.findIndex((l) => l.key === level.key);
    setLevelKey((next.levels[i] ?? next.levels[next.levels.length - 1]).key);
  };

  const code = level.code ?? offering.code;

  return (
    <div ref={content} style={{ "--accent": accent } as React.CSSProperties}>
      {(boards.length > 1 || offering.levels.length > 1) && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          {boards.length > 1 && (
            <Segmented
              label="Exam board"
              value={boardId}
              onChange={pickBoard}
              options={boards.map((b) => ({ value: b.id, label: b.shortName }))}
              variant="tabs"
            />
          )}
          {offering.levels.length > 1 && (
            <Segmented
              label="Level"
              value={level.key}
              onChange={setLevelKey}
              options={offering.levels.map((l) => ({ value: l.key, label: l.label }))}
              variant="pill"
            />
          )}
        </div>
      )}

      <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="space-y-14">
          {/* Summary */}
          <section aria-labelledby="summary-h">
            <h2 id="summary-h" className="sr-only">
              Summary
            </h2>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Code", code ? `${board.shortName} ${code}` : board.shortName],
                ["Grading", offering.grading],
                ["Exam sessions", offering.examSessions.join(" · ")],
                ["Syllabus", offering.syllabusYears ?? "Being confirmed"],
              ].map(([k, v]) => (
                <div key={k} data-swap className="rounded-2xl bg-surface p-4 ring-1 ring-ink/8">
                  <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{k}</dt>
                  <dd className="mt-1 font-display text-lg leading-snug font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            {offering.notes && (
              <p data-swap className="mt-4 text-sm text-muted">
                {offering.notes}
              </p>
            )}
          </section>

          {/* What's included */}
          <section aria-labelledby="incl-h">
            <h2 id="incl-h" className="font-display text-h3 font-semibold">
              What&apos;s included
            </h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {offering.includes.map((item) => (
                <li key={item} data-swap className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 ring-1 ring-ink/8">
                  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-[color-mix(in_oklab,var(--accent)_22%,var(--surface))]">
                    <svg viewBox="0 0 20 20" className="size-4">
                      <path d="M4.5 10.5 8 14l7.5-8" fill="none" stroke="#1b2340" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="font-medium">{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <Topics key={offering.id} topics={offering.topics} />

          {/* Exam papers */}
          <section aria-labelledby="papers-h">
            <h2 id="papers-h" className="font-display text-h3 font-semibold">
              Exam papers <span className="text-muted">· {level.label}</span>
            </h2>
            {level.papers ? (
              <div className="mt-5 overflow-x-auto rounded-2xl bg-surface ring-1 ring-ink/8" data-lenis-prevent>
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="text-xs tracking-wide text-muted uppercase">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Paper</th>
                      <th className="px-4 py-3 font-semibold">Format</th>
                      <th className="px-4 py-3 font-semibold">Time</th>
                      <th className="px-4 py-3 text-right font-semibold">Marks</th>
                      <th className="px-4 py-3 text-right font-semibold">Weighting</th>
                    </tr>
                  </thead>
                  <tbody>
                    {level.papers.map((p) => (
                      <tr key={p.name} data-swap className="border-t border-line">
                        <td className="px-4 py-3 font-display font-semibold">{p.name}</td>
                        <td className="px-4 py-3">{p.format}</td>
                        <td className="px-4 py-3 whitespace-nowrap">{p.duration}</td>
                        <td className="px-4 py-3 text-right tabular-nums">{p.marks ?? "—"}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums">{p.weight}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p data-swap className="mt-4 rounded-2xl bg-surface px-5 py-4 text-muted ring-1 ring-ink/8">
                We&apos;re confirming the paper structure against the official {board.shortName} specification. It will appear here soon.
              </p>
            )}
          </section>
        </div>

        {/* Price */}
        <aside className="lg:sticky lg:top-28" aria-labelledby="price-h">
          <div data-swap className="rounded-[28px] bg-surface p-6 shadow-[0_24px_60px_-32px_rgb(27_35_64/0.5)] ring-1 ring-ink/8">
            <div className="flex items-center justify-between gap-3">
              <h2 id="price-h" className="font-display text-sm font-semibold tracking-wide text-muted uppercase">
                {level.label}
              </h2>
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-[#1b2340]">{free ? "Free for now" : "Sample price"}</span>
            </div>
            {free ? (
              <>
                <p className="mt-3 font-display text-5xl font-semibold">Free</p>
                <p className="mt-1 text-sm text-muted">{code ? `${board.shortName} ${code}` : board.name} · join a batch with a teacher straight away</p>
                {offering.addOn && (
                  <p className="mt-4 rounded-xl bg-bg px-3 py-2 text-sm">
                    <span className="font-semibold">{offering.addOn.name}</span> <span className="text-muted">included</span>
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="mt-3 font-display text-5xl font-semibold tabular-nums">{inr(level.pricePaise)}</p>
                <p className="mt-1 text-sm text-muted">incl. GST · {code ? `${board.shortName} ${code}` : board.name}</p>
                {offering.addOn && (
                  <p className="mt-4 rounded-xl bg-bg px-3 py-2 text-sm">
                    <span className="font-semibold">{offering.addOn.name}</span>{" "}
                    <span className="text-muted">+{inr(offering.addOn.pricePaise)}</span>
                  </p>
                )}
              </>
            )}
            <div className="mt-6 grid gap-3">
              {free ? (
                <EnrolOffering offeringId={offering.id} level={level.key} />
              ) : (
                <MarketingButton href={`/learn/enrol?offering=${encodeURIComponent(offering.id)}&level=${encodeURIComponent(level.key)}`} size="lg" className="w-full" wrapperClassName="w-full">
                  Enrol
                </MarketingButton>
              )}
              <MarketingButton href={signupHref} variant="secondary" className="w-full">
                Watch a free preview
              </MarketingButton>
            </div>
            {!free && <p className="mt-4 text-xs text-muted">Prices are samples while the course catalogue is being finalised.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}

/**
 * Board tabs (an underline that slides) or the level switch (a pill that
 * slides). One highlight element moves by transform; arrow keys move between
 * options (tabs pattern) and selection follows focus without animation.
 */
function Segmented({
  label,
  value,
  onChange,
  options,
  variant,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  variant: "tabs" | "pill";
}) {
  const list = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ x: number; w: number; ready: boolean } | null>(null);
  const id = useId();

  useLayoutEffect(() => {
    const measure = () => {
      const el = list.current?.querySelector<HTMLElement>("[aria-selected=true]");
      if (el) setMark((m) => ({ x: el.offsetLeft, w: el.offsetWidth, ready: m !== null }));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [value]);

  const onKey = (e: React.KeyboardEvent) => {
    const i = options.findIndex((o) => o.value === value);
    const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -2;
    if (next === -2) return;
    e.preventDefault();
    const o = options[(next + options.length) % options.length];
    onChange(o.value);
    list.current?.querySelector<HTMLElement>(`[data-value="${o.value}"]`)?.focus();
  };

  return (
    <div>
      <p id={id} className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">
        {label}
      </p>
      <div
        ref={list}
        role="tablist"
        aria-labelledby={id}
        onKeyDown={onKey}
        className={`relative inline-flex ${variant === "pill" ? "rounded-full bg-ink/6 p-1" : "gap-6 border-b-2 border-line"}`}
      >
        {mark && (
          <span
            aria-hidden
            className={`absolute left-0 ${mark.ready ? "transition-[translate,width] duration-[var(--dur-panel)] ease-pop" : ""} ${
              variant === "pill"
                ? "inset-y-1 rounded-full bg-surface shadow-[0_2px_8px_-2px_rgb(27_35_64/0.25)]"
                : "-bottom-0.5 h-[3px] rounded-full bg-[var(--accent)]"
            }`}
            style={{ translate: `${mark.x}px 0`, width: mark.w }}
          />
        )}
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="tab"
              data-value={o.value}
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(o.value)}
              className={`relative font-display font-semibold transition-colors duration-[var(--dur-micro)] ${
                variant === "pill" ? "min-h-10 rounded-full px-5 text-sm" : "min-h-11 pb-2 text-lg"
              } ${on ? "text-ink" : "text-muted hover:text-ink"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Syllabus topics: the first few are shown; "Show all" unfolds the rest like
 * paper (each row rotates down from its top edge, staggered).
 */
function Topics({ topics }: { topics: string[] | null }) {
  const [all, setAll] = useState(false);
  const extra = useRef<HTMLOListElement>(null);
  const FIRST = 4;

  useEffect(() => {
    if (!all || !extra.current || prefersReducedMotion()) return;
    gsap.fromTo(
      extra.current.children,
      { rotationX: -80, opacity: 0, transformPerspective: 700, transformOrigin: "50% 0%" },
      { rotationX: 0, opacity: 1, duration: DUR.base, ease: "elastic.out(1, 0.8)", stagger: STAGGER.card },
    );
  }, [all]);

  return (
    <section aria-labelledby="topics-h">
      <h2 id="topics-h" className="font-display text-h3 font-semibold">
        Syllabus topics
      </h2>
      {topics?.length ? (
        <>
          <ol className="mt-5 grid gap-2">
            {topics.slice(0, FIRST).map((t, i) => (
              <Row key={t} t={t} i={i} />
            ))}
          </ol>
          {topics.length > FIRST &&
            (all ? (
              <ol ref={extra} start={FIRST + 1} className="mt-2 grid gap-2">
                {topics.slice(FIRST).map((t, i) => (
                  <Row key={t} t={t} i={i + FIRST} />
                ))}
              </ol>
            ) : (
              <button
                type="button"
                onClick={() => setAll(true)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-display font-semibold text-brand-strong transition-colors hover:bg-brand/8"
              >
                Show all {topics.length} topics
                <svg viewBox="0 0 12 12" className="size-3" aria-hidden>
                  <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            ))}
        </>
      ) : (
        <p className="mt-4 rounded-2xl bg-surface px-5 py-4 text-muted ring-1 ring-ink/8">
          We&apos;re confirming the topic list against the official syllabus. It will appear here soon.
        </p>
      )}
    </section>
  );
}

function Row({ t, i }: { t: string; i: number }) {
  return (
    <li className="flex items-center gap-4 rounded-2xl bg-surface px-4 py-3 ring-1 ring-ink/8">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[color-mix(in_oklab,var(--accent)_22%,var(--surface))] font-display text-sm font-semibold tabular-nums">
        {i + 1}
      </span>
      <span className="font-medium">{t}</span>
    </li>
  );
}
