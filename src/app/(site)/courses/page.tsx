import type { Metadata } from "next";
import Link from "next/link";
import { ViewTransition } from "react";
import { Accent } from "@/components/marketing/accent";
import { getMenu } from "@/lib/programmes";

export const metadata: Metadata = {
  title: "Courses",
  description: "Economics, Business and Accounting courses for IGCSE, O Level, AS & A Level, IB Diploma and AP.",
};

export const revalidate = 3600;

/** Every programme and its subjects; each card's title morphs into its subject page. */
export default async function CoursesPage() {
  const programmes = await getMenu();
  return (
    <div className="container-site pt-[clamp(120px,15vw,170px)] pb-28">
      <h1 className="font-display text-display font-semibold tracking-tight">
        All <Accent text="*c*ourses" />
      </h1>
      <p className="rise-in mt-4 max-w-xl text-body text-muted [--i:1]">Pick your programme and subject. Every course is mapped to its official syllabus.</p>

      <div className="mt-14 space-y-14">
        {programmes.map((p, pi) => (
          <section key={p.id} aria-labelledby={`p-${p.id}`} className="rise-in" style={{ "--accent": p.accent, "--i": pi + 2 } as React.CSSProperties}>
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h2 id={`p-${p.id}`} className="flex items-center gap-3 font-display text-h3 font-semibold">
                <span aria-hidden className="size-3 rounded-full bg-[var(--accent)]" />
                {p.name}
              </h2>
              <p className="text-muted">{p.helper}</p>
            </div>
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {p.subjects.map((s) => (
                <li key={s.id}>
                  <Link
                    href={s.href}
                    transitionTypes={["forward"]}
                    className="lift group flex h-full flex-col gap-3 rounded-2xl bg-surface p-5 ring-1 ring-ink/8 transition-colors hover:ring-[var(--accent)]"
                  >
                    <span className="flex items-center justify-between">
                      <ViewTransition name={`subject-${p.id}-${s.id}`} share="morph">
                        <span className="inline-block font-display text-2xl font-semibold">{s.name}</span>
                      </ViewTransition>
                      <span aria-hidden className="text-brand-strong transition-transform duration-[var(--dur-ui)] group-hover:translate-x-1">
                        →
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {s.chips.map((c) => (
                        <span key={c.board + c.code} className="rounded-full bg-bg px-2.5 py-0.5 text-xs font-semibold ring-1 ring-ink/10">
                          {c.board}
                          {c.code && <span className="ml-1 font-normal text-muted tabular-nums">{c.code}</span>}
                        </span>
                      ))}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
