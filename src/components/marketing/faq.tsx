"use client";

import Link from "@/components/app-link";
import { useId, useState } from "react";
import type { FaqItem } from "@/lib/faq";
import { Reveal, SplitHeading } from "./reveal";

/** One column of the two-column accordion; `start` offsets the ids so open state is shared. */
function Column({
  items,
  start,
  open,
  setOpen,
  uid,
}: {
  items: FaqItem[];
  start: number;
  open: number | null;
  setOpen: (i: number | null) => void;
  uid: string;
}) {
  return (
    <Reveal as="ul" stagger={0.05} className="border-t-2 border-ink/10">
      {items.map(({ q, a }, k) => {
        const i = start + k;
        const isOpen = open === i;
        return (
          <li key={q} className="border-b-2 border-ink/10">
            <h3>
              <button
                type="button"
                id={`${uid}-b${i}`}
                aria-expanded={isOpen}
                aria-controls={`${uid}-p${i}`}
                onClick={() => setOpen(isOpen ? null : i)}
                className="group flex w-full items-center justify-between gap-6 py-4 text-left font-display text-lg font-semibold text-ink focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-brand-strong md:py-5"
              >
                <span className="transition-colors group-hover:text-brand-strong">{q}</span>
                <span
                  aria-hidden
                  className={`relative grid size-9 shrink-0 place-items-center rounded-full transition-[background-color,rotate] duration-300 ${
                    isOpen ? "rotate-45 bg-accent" : "bg-ink/6 group-hover:bg-ink/10"
                  }`}
                >
                  <span className="absolute h-0.5 w-3.5 rounded-full bg-ink" />
                  <span className="absolute h-3.5 w-0.5 rounded-full bg-ink" />
                </span>
              </button>
            </h3>
            <div
              id={`${uid}-p${i}`}
              role="region"
              aria-labelledby={`${uid}-b${i}`}
              inert={!isOpen}
              className={`grid transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="overflow-hidden">
                <div className="max-w-[60ch] pr-12 pb-5 text-body text-muted">{a}</div>
              </div>
            </div>
          </li>
        );
      })}
    </Reveal>
  );
}

/**
 * FAQ (spec §10): same accessible disclosure pattern as Subjects, one open at
 * a time, but calm: a smooth height change (CSS grid rows), no paper fold.
 * The homepage shows the key questions (lib/faq.tsx, `home`) and links to the full page.
 */
export function Faq({ items }: { items: FaqItem[] }) {
  const uid = useId();
  const [open, setOpen] = useState<number | null>(null);
  const half = Math.ceil(items.length / 2);

  return (
    <section id="faq" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad-compact">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SplitHeading text="Questions, *a*nswered." className="font-display text-h2 font-semibold tracking-tight text-ink" />
          <Link href="/faq" className="link-draw font-display text-lg font-semibold text-brand-strong">
            All questions <span aria-hidden>→</span>
          </Link>
        </div>
        <div className="mt-8 grid gap-x-12 md:mt-10 md:grid-cols-2 md:items-start">
          <Column items={items.slice(0, half)} start={0} open={open} setOpen={setOpen} uid={uid} />
          {/* On phones the second column continues the first list, so drop its top rule. */}
          <div className="-mt-0.5 md:mt-0">
            <Column items={items.slice(half)} start={half} open={open} setOpen={setOpen} uid={uid} />
          </div>
        </div>
      </div>
    </section>
  );
}

/** One accordion for a group of questions on the FAQ page. */
export function FaqGroup({ items }: { items: FaqItem[] }) {
  const uid = useId();
  const [open, setOpen] = useState<number | null>(null);
  return <Column items={items} start={0} open={open} setOpen={setOpen} uid={uid} />;
}
