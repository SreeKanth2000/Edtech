"use client";

import Image from "next/image";
import Link from "@/components/app-link";
import { useRef, useState } from "react";
import { formatINR } from "@/lib/money";
import { DUR, EASE, gsap, hasFinePointer, REVEAL, STAGGER, useGSAP } from "@/lib/motion";
import { bootFlags } from "./site-status";
import { SUBJECTS } from "./subjects-data";

export type CourseCardData = {
  id: string;
  href: string;
  title: string;
  summary: string;
  /** Chips on the card, e.g. "IGCSE Economics" and "Cambridge". */
  qualificationLabel: string;
  board: string;
  /** Qualification id (or, for older courses, the subject name): picks the cover colour. */
  subject: string;
  pricePaise?: number;
  thumbnail?: string | null;
  freePreview?: boolean;
  /** Placeholder card shown before any course is published. */
  sample?: boolean;
};

const SUBJECT_COLOR: [RegExp, string][] = [
  [/math/i, "#2f80ff"],
  [/sci|phys|chem|bio/i, "#3dd6a3"],
  [/eng/i, "#ff6b5e"],
  [/social|hist|geo|civic|econ/i, "#ffc83d"],
  [/hindi/i, "#b98cff"],
  [/comput|coding|program/i, "#22b8cf"],
];
const colorFor = (subject: string) =>
  SUBJECTS.find((s) => s.slug === subject)?.color ?? SUBJECT_COLOR.find(([re]) => re.test(subject))?.[1] ?? "#2f80ff";

/** A paper-pattern cover for courses without a thumbnail: folded triangles in the subject's colour. */
function PaperCover({ subject }: { subject: string }) {
  const c = colorFor(subject);
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
      <rect width="320" height="180" fill={`color-mix(in oklab, ${c} 30%, #fff9f0)`} />
      <path d="M0 180 120 40l90 140z" fill={c} opacity="0.85" />
      <path d="M120 40 210 180h110V60z" fill={c} opacity="0.55" />
      <path d="M200 0h120v70L240 30z" fill="#fff" opacity="0.5" />
      <path d="M0 0h90L30 70 0 40z" fill="#fff" opacity="0.35" />
      <circle cx="262" cy="118" r="18" fill="#fff" opacity="0.7" />
    </svg>
  );
}

/** Desktop: tilts up to 8° toward the cursor with a moving gloss, lifts 6 px. */
function TiltCard({ course }: { course: CourseCardData }) {
  const ref = useRef<HTMLAnchorElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el || !bootFlags().motionOk || !hasFinePointer()) return;
      const rx = gsap.quickTo(el, "rotationX", { duration: 0.4, ease: EASE.out });
      const ry = gsap.quickTo(el, "rotationY", { duration: 0.4, ease: EASE.out });
      gsap.set(el, { transformPerspective: 800 });
      const move = (e: PointerEvent) => {
        const r = el.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        rx(-py * 16);
        ry(px * 16);
        el.style.setProperty("--gx", `${(px + 0.5) * 100}%`);
        el.style.setProperty("--gy", `${(py + 0.5) * 100}%`);
      };
      const enter = () => gsap.to(el, { y: -6, duration: DUR.fast, ease: EASE.out });
      const leave = () => {
        rx(0);
        ry(0);
        gsap.to(el, { y: 0, duration: DUR.base, ease: EASE.out });
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerenter", enter);
      el.addEventListener("pointerleave", leave);
      return () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerenter", enter);
        el.removeEventListener("pointerleave", leave);
      };
    },
    { scope: ref },
  );

  return (
    <Link
      ref={ref}
      href={course.href}
      data-cursor-label="View"
      className="group relative flex h-full flex-col overflow-hidden rounded-[26px] bg-surface shadow-[0_6px_0_rgba(27,35,64,0.06),0_24px_50px_-36px_rgba(27,35,64,0.5)] ring-1 ring-ink/6 transition-shadow duration-300 [transform-style:preserve-3d] hover:shadow-[0_6px_0_rgba(27,35,64,0.06),0_40px_70px_-34px_rgba(27,35,64,0.55)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-brand-strong"
    >
      <div className="relative aspect-[16/9] overflow-hidden">
        {course.thumbnail ? (
          <Image src={course.thumbnail} alt="" fill unoptimized sizes="(min-width: 768px) 33vw, 85vw" className="object-cover" />
        ) : (
          <PaperCover subject={course.subject} />
        )}
        <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
          {course.sample && <span className="rounded-full bg-ink px-3 py-1 font-display text-xs font-semibold text-surface">Sample course</span>}
          {course.freePreview && (
            <span className="rounded-full bg-accent px-3 py-1 font-display text-xs font-semibold text-ink shadow-[0_2px_0_#c9921a]">Free preview</span>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5 md:p-6">
        <div className="flex flex-wrap gap-1.5">
          {[course.qualificationLabel, course.board].filter(Boolean).map((chip) => (
            <span key={chip} className="rounded-full bg-bg px-2.5 py-0.5 font-display text-xs font-semibold text-muted ring-1 ring-ink/8">
              {chip}
            </span>
          ))}
        </div>
        <h3 className="mt-3 font-display text-xl leading-snug font-semibold text-ink">{course.title}</h3>
        <p className="mt-1.5 line-clamp-1 text-sm text-muted">{course.summary}</p>
        <p className="mt-auto pt-5 font-display text-ink">
          {course.sample ? (
            <span className="text-sm font-semibold text-muted">Price coming soon</span>
          ) : course.pricePaise ? (
            <>
              <span className="text-xl font-bold">{formatINR(course.pricePaise)}</span>{" "}
              <span className="text-xs text-muted">incl. GST</span>
            </>
          ) : (
            <span className="text-xl font-bold">Free</span>
          )}
        </p>
      </div>
      {/* Glossy highlight that follows the cursor. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "radial-gradient(420px circle at var(--gx,50%) var(--gy,0%), rgba(255,255,255,0.45), transparent 45%)" }}
      />
    </Link>
  );
}

/** Three columns on desktop; on phones a scroll-snap carousel with previous / next buttons. */
export function CourseRail({ courses }: { courses: CourseCardData[] }) {
  const list = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: courses.length <= 1 });

  // Cards rise in with a 0.1 s stagger (same pre-hide contract as Reveal).
  useGSAP(
    () => {
      const el = list.current;
      if (!el) return;
      if (bootFlags().motionOk) {
        gsap.set(el.children, { opacity: 0, y: REVEAL.y });
        gsap.to(el.children, {
          opacity: 1,
          y: 0,
          duration: DUR.base,
          ease: EASE.out,
          stagger: STAGGER.card,
          scrollTrigger: { trigger: el, start: REVEAL.start, once: true },
        });
      }
      el.dataset.revealed = "";
    },
    { scope: list },
  );

  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  const step = (dir: 1 | -1) => {
    const el = list.current;
    const card = el?.querySelector("li");
    if (!el || !card) return;
    el.scrollBy({ left: dir * (card.getBoundingClientRect().width + 16), behavior: bootFlags().motionOk ? "smooth" : "auto" });
  };

  return (
    <div className="mt-8 md:mt-10">
      <ul
        ref={list}
        data-reveal="scroll"
        onScroll={onScroll}
        aria-label="Featured courses"
        className="-mx-[clamp(20px,5vw,64px)] flex snap-x snap-mandatory scroll-px-[clamp(20px,5vw,64px)] gap-4 overflow-x-auto px-[clamp(20px,5vw,64px)] pt-2 pb-6 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-3 md:gap-8 md:overflow-visible md:px-0"
      >
        {courses.map((c) => (
          <li key={c.id} className="w-[82%] shrink-0 snap-start sm:w-[55%] md:w-auto">
            <TiltCard course={c} />
          </li>
        ))}
      </ul>
      <div className="mt-2 flex justify-end gap-3 md:hidden">
        {([-1, 1] as const).map((dir) => (
          <button
            key={dir}
            type="button"
            onClick={() => step(dir)}
            disabled={dir < 0 ? edge.start : edge.end}
            aria-label={dir < 0 ? "Previous course" : "Next course"}
            className="grid size-12 place-items-center rounded-full bg-surface text-xl text-ink ring-2 ring-ink/12 shadow-[0_4px_0_rgba(27,35,64,0.1)] transition-opacity disabled:opacity-35 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-brand-strong"
          >
            <span aria-hidden>{dir < 0 ? "←" : "→"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
