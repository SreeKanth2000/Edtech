import { CATALOGUE } from "@/lib/content/catalogue";
import { MarketingButton } from "./button";
import { CoursesMenuTrigger } from "./courses-menu";
import { Reveal, SplitHeading } from "./reveal";

export const HERO_SUB =
  "Short video lessons, notes, quizzes and exam practice from expert teachers, mapped to your Economics syllabus.";

/** Facts only, derived from the syllabus files: no invented student counts or results. */
const HERO_FACTS = [
  { value: String(CATALOGUE.length), label: "Economics qualifications" },
  { value: String(CATALOGUE.reduce((n, q) => n + q.unitCount, 0)), label: "syllabus units mapped" },
  { value: "Free", label: "preview lessons" },
  { value: "Q&A", label: "with teachers under every lesson" },
];

/**
 * Hero (spec §3). Server-rendered: the text and buttons are in the HTML and
 * usable before any 3D code loads. The planet itself is the fixed stage
 * behind (PlanetWorld). On the first visit the text rises in after the
 * loader; on return visits it is simply there.
 */
export function Hero() {
  return (
    <section
      className="relative flex min-h-svh flex-col pt-[88px] md:min-h-[max(100svh,640px)] md:justify-center md:pt-0"
    >
      <div className="container-site w-full">
        <div className="max-w-[34rem] md:max-w-none md:w-[min(42%,34rem)]">
          <Reveal mode="intro">
            <p className="inline-flex flex-wrap items-center gap-x-2 rounded-full bg-surface/80 px-4 py-2 font-display text-sm font-medium text-ink shadow-[0_4px_16px_-8px_rgba(27,35,64,0.3)] ring-1 ring-ink/8 backdrop-blur">
              <span className="size-2 rounded-full bg-mint" aria-hidden />
              Economics · IBDP · IGCSE · AS & A Level
            </p>
          </Reveal>

          <SplitHeading
            as="h1"
            mode="intro"
            text="Learn *s*marter, play *h*arder."
            className="mt-6 font-display text-display font-semibold tracking-tight text-balance text-ink"
          />

          <Reveal mode="intro" delay={0.25}>
            <p className="mt-6 max-w-[30rem] text-body text-muted">{HERO_SUB}</p>
          </Reveal>

          <Reveal mode="intro" delay={0.4} className="mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <MarketingButton href="/signup" size="lg" className="w-full sm:w-auto" wrapperClassName="w-full sm:w-auto">
              Start learning
              <svg viewBox="0 0 20 20" className="size-5 transition-transform group-hover/btn:translate-x-1" aria-hidden>
                <path d="M4 10h11m-4-4 4 4-4 4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </MarketingButton>
            <CoursesMenuTrigger className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-full bg-surface px-8 font-display text-lg font-semibold text-ink shadow-[0_5px_0_0_rgba(27,35,64,0.12)] ring-2 ring-ink/12 transition-[translate,scale,box-shadow] duration-300 ease-pop select-none hover:-translate-y-0.5 hover:ring-ink/25 active:translate-y-[3px] active:scale-x-[1.03] active:scale-y-[0.94] active:shadow-[0_2px_0_0_rgba(27,35,64,0.12)] active:duration-[var(--dur-press)] active:ease-out aria-expanded:ring-brand-strong/50 sm:w-auto">
              Courses
            </CoursesMenuTrigger>
          </Reveal>

          <Reveal as="ul" mode="intro" delay={0.55} stagger={0.06} className="mt-8 grid max-w-[30rem] grid-cols-2 gap-2 sm:grid-cols-4 md:max-w-none">
            {HERO_FACTS.map((f) => (
              <li key={f.label} className="rounded-2xl bg-surface/80 px-3 py-2.5 ring-1 ring-ink/8 backdrop-blur">
                <p className="font-display text-lg leading-tight font-semibold text-ink">{f.value}</p>
                <p className="text-xs leading-snug text-muted">{f.label}</p>
              </li>
            ))}
          </Reveal>
        </div>
      </div>

      <ScrollCue />
    </section>
  );
}

/** "Scroll to explore" with a bobbing paper plane, bottom centre. */
function ScrollCue() {
  return (
    <Reveal mode="intro" delay={0.8} className="pointer-events-none absolute inset-x-0 bottom-6 hidden justify-center md:flex">
      <p className="flex flex-col items-center gap-2 font-display text-sm font-medium text-muted">
        <svg viewBox="0 0 40 24" className="animate-bob h-6 w-10" aria-hidden>
          <path d="M2 12 38 2 22 22 18 14Z" fill="var(--surface)" stroke="var(--ink)" strokeOpacity="0.5" strokeLinejoin="round" />
          <path d="M18 14 38 2" stroke="var(--ink)" strokeOpacity="0.5" />
        </svg>
        Scroll to explore
      </p>
    </Reveal>
  );
}
