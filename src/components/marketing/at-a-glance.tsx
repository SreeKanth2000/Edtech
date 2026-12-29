import Link from "@/components/app-link";
import type { MenuProgramme } from "@/lib/programmes";
import { Reveal, SplitHeading } from "./reveal";

/** Levels worth naming (a single "Full course" says nothing). */
const namedLevels = (levels: string[]) => (levels.length > 1 ? levels : []);

/**
 * Every programme with its subjects, boards, syllabus codes and levels, from the
 * D1 catalogue (the same data as the Courses menu), each subject linking to its page.
 */
export function AtAGlance({ programmes }: { programmes: MenuProgramme[] }) {
  return (
    <section id="at-a-glance" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad-compact">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SplitHeading text="Your syllabus at a *g*lance." className="font-display text-h2 font-semibold tracking-tight text-ink" />
          <Link href="/courses" className="link-draw font-display text-lg font-semibold text-brand-strong">
            All courses <span aria-hidden>→</span>
          </Link>
        </div>

        <Reveal as="ul" stagger={0.08} className="mt-8 grid gap-4 md:mt-10 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
          {programmes.map((p) => (
            <li
              key={p.id}
              className="lift flex flex-col rounded-[28px] bg-surface p-6 shadow-[0_6px_0_rgba(27,35,64,0.06),0_24px_50px_-36px_rgba(27,35,64,0.5)] ring-1 ring-ink/6"
            >
              <span aria-hidden className="h-1.5 w-12 rounded-full" style={{ background: p.accent }} />
              <h3 className="mt-4 font-display text-h3 font-semibold text-ink">{p.name}</h3>
              <p className="mt-1 text-sm text-muted">{p.helper}</p>
              <ul className="mt-5 divide-y-2 divide-ink/8 border-y-2 border-ink/8">
                {p.subjects.map((s) => (
                  <li key={s.id}>
                    <Link href={s.href} className="group flex items-start justify-between gap-3 py-3">
                      <span className="min-w-0">
                        <span className="block font-display font-semibold text-ink transition-colors duration-[var(--dur-ui)] group-hover:text-brand-strong">
                          {s.name}
                        </span>
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {s.chips.map((c) => (
                            <span key={c.board + c.code} className="rounded-full bg-bg px-2 py-0.5 text-xs font-semibold text-ink ring-1 ring-ink/10">
                              {c.board}
                              {c.code ? ` ${c.code}` : ""}
                              {namedLevels(c.levels).length > 0 && <span className="font-normal text-muted"> · {namedLevels(c.levels).join(" / ")}</span>}
                            </span>
                          ))}
                        </span>
                      </span>
                      <span aria-hidden className="mt-0.5 text-brand-strong transition-transform duration-[var(--dur-ui)] group-hover:translate-x-1">
                        →
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}
