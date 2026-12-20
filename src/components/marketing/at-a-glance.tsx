import { qualificationHref } from "@/lib/content/catalogue";
import Link from "@/components/app-link";
import { Reveal, SplitHeading } from "./reveal";
import { SUBJECTS } from "./subjects-data";

/**
 * TODO(owner): add real, consented student or parent quotes here. The block
 * below stays hidden while this list is empty: no invented testimonials.
 */
const TESTIMONIALS: { quote: string; name: string; detail: string }[] = [];

/** Compact side-by-side facts per qualification, all from content/syllabus. */
export function AtAGlance() {
  return (
    <section id="at-a-glance" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad-compact">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SplitHeading text="Your syllabus at a *g*lance." className="font-display text-h2 font-semibold tracking-tight text-ink" />
          <Link href="/courses" className="link-draw font-display text-lg font-semibold text-brand-strong">
            Compare courses <span aria-hidden>→</span>
          </Link>
        </div>

        <Reveal as="ul" stagger={0.1} className="mt-8 grid gap-4 md:mt-10 md:grid-cols-3 md:gap-6">
          {SUBJECTS.map((s) => (
            <li
              key={s.slug}
              className="flex flex-col rounded-[28px] bg-surface p-6 shadow-[0_6px_0_rgba(27,35,64,0.06),0_24px_50px_-36px_rgba(27,35,64,0.5)] ring-1 ring-ink/6 transition-shadow duration-300 hover:shadow-[0_6px_0_rgba(27,35,64,0.06),0_40px_70px_-34px_rgba(27,35,64,0.55)]"
            >
              <span aria-hidden className="h-1.5 w-12 rounded-full" style={{ background: s.color }} />
              <h3 className="mt-4 font-display text-h3 font-semibold text-ink">{s.name}</h3>
              <p className="mt-1 text-sm text-muted">{s.chips[0]}</p>
              <dl className="mt-5 grid grid-cols-3 gap-2 border-y-2 border-ink/8 py-4 text-center">
                <div>
                  <dt className="text-xs text-muted">Levels</dt>
                  <dd className="mt-0.5 font-display text-sm font-semibold text-ink">{s.chips[1]}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Units</dt>
                  <dd className="mt-0.5 font-display text-sm font-semibold text-ink">{s.unitCount}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Syllabus</dt>
                  <dd className="mt-0.5 font-display text-sm font-semibold text-ink">{s.version}</dd>
                </div>
              </dl>
              <p className="mt-4 line-clamp-3 text-sm text-ink/85">{s.body}</p>
              <Link href={qualificationHref(s.slug)} className="link-draw mt-auto w-fit pt-5 font-display font-semibold text-brand-strong">
                View courses <span aria-hidden>→</span>
              </Link>
            </li>
          ))}
        </Reveal>

        {TESTIMONIALS.length > 0 && (
          <Reveal as="ul" stagger={0.1} className="mt-6 grid gap-4 md:grid-cols-3 md:gap-6">
            {TESTIMONIALS.map((t) => (
              <li key={t.name} className="rounded-[28px] bg-surface p-6 ring-1 ring-ink/6">
                <blockquote className="text-body text-ink/85">“{t.quote}”</blockquote>
                <p className="mt-4 font-display text-sm font-semibold text-ink">{t.name}</p>
                <p className="text-xs text-muted">{t.detail}</p>
              </li>
            ))}
          </Reveal>
        )}
      </div>
    </section>
  );
}
