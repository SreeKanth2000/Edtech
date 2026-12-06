"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Reveal, SplitHeading } from "./reveal";

const link = "link-draw font-semibold text-brand-strong";

/** Draft answers (spec §10). Anything that depends on a business decision links to its policy page. */
const QUESTIONS: { q: string; a: ReactNode }[] = [
  {
    q: "Which syllabi do you cover?",
    a: "Economics for the IB Diploma Programme (SL and HL), Cambridge IGCSE (0455) and Cambridge International AS & A Level (9708). Each course page shows its exact syllabus.",
  },
  {
    q: "How do the courses work?",
    a: "Recorded video lessons, notes and quizzes, topic by topic, at your own pace, with exam-style practice mapped to the syllabus.",
  },
  {
    q: "Can I try before I buy?",
    a: "Yes. Every course has free preview lessons you can watch first.",
  },
  {
    q: "How long do I get access?",
    a: (
      <>
        Access lasts for the period shown on each course page. See our{" "}
        <Link href="/terms" className={link}>
          terms
        </Link>{" "}
        for the details.
      </>
    ),
  },
  {
    q: "What if I have a doubt?",
    a: "Ask under any lesson, and your teacher replies right there.",
  },
  {
    q: "Which devices can I use?",
    a: "Any phone, tablet or computer with a modern browser.",
  },
  {
    q: "How do payments work?",
    a: "Pay by UPI, card or netbanking through Razorpay. You get a GST invoice by email.",
  },
  {
    q: "What is your refund policy?",
    a: (
      <>
        Please read our{" "}
        <Link href="/refunds" className={link}>
          refund policy
        </Link>{" "}
        for when and how refunds work.
      </>
    ),
  },
];

/**
 * FAQ (spec §10): same accessible disclosure pattern as Subjects, one open at
 * a time, but calm: a smooth height change (CSS grid rows), no paper fold.
 */
export function Faq() {
  const uid = useId();
  const [open, setOpen] = useState<number | null>(null);

  return (
    <section id="faq" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
        <div>
          <SplitHeading text="Questions, *a*nswered." className="font-display text-h2 font-semibold tracking-tight text-ink md:sticky md:top-28" />
        </div>
        <Reveal as="ul" stagger={0.05} className="border-t-2 border-ink/10">
          {QUESTIONS.map(({ q, a }, i) => {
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
                    className="group flex w-full items-center justify-between gap-6 py-5 text-left font-display text-lg font-semibold text-ink focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-brand-strong md:py-6 md:text-xl"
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
                    <p className="max-w-[60ch] pr-12 pb-6 text-body text-muted">{a}</p>
                  </div>
                </div>
              </li>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}
