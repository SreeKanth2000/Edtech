import { MarketingButton } from "./button";
import { Reveal, SplitHeading } from "./reveal";

/**
 * SAMPLE PRICES. Placeholders until the owner sets real pricing; the section
 * says so on screen ("Sample prices, final pricing coming soon."). Replace
 * these values, then remove that line.
 */
const SAMPLE_PLANS = [
  {
    name: "Single course",
    price: "₹1,499",
    per: "per course",
    points: ["One course for your syllabus", "Video lessons, notes and quizzes", "Free preview lessons before you pay", "Ask doubts under any lesson"],
  },
  {
    name: "Subject bundle",
    price: "₹3,999",
    per: "per bundle",
    popular: true,
    points: ["Every course for one syllabus level", "Topic tests and mock exams", "Progress tracking for every chapter", "Ask doubts under any lesson"],
  },
  {
    name: "Full class pack",
    price: "₹7,999",
    per: "per class",
    points: ["Every course for your syllabus, all levels", "Everything in the subject bundle", "One payment, one GST invoice"],
  },
] as const;

function Check({ light }: { light?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className="mt-0.5 size-5 shrink-0" aria-hidden>
      <circle cx="10" cy="10" r="10" fill={light ? "rgba(255,255,255,0.2)" : "#3dd6a3"} />
      <path d="m6 10.5 2.6 2.5L14 7.5" fill="none" stroke={light ? "#fff" : "#1b2340"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Pricing preview (spec §9). Server-rendered; cards rise in with a stagger. */
export function PricingPreview() {
  return (
    <section id="pricing" className="relative z-10 scroll-mt-20 bg-bg">
      <div className="container-site section-pad-compact">
        <div className="mx-auto max-w-2xl text-center">
          <SplitHeading text="Simple, *h*onest pricing." className="font-display text-h2 font-semibold tracking-tight text-ink" />
          <p className="mt-4 text-body text-muted">Pay once per course. No hidden fees. Prices include 18% GST.</p>
        </div>

        <Reveal as="ul" stagger={0.1} className="mt-10 grid items-stretch gap-6 md:mt-12 md:grid-cols-3 md:gap-8">
          {SAMPLE_PLANS.map((p) => {
            const hi = "popular" in p && p.popular;
            return (
              <li
                key={p.name}
                className={`group relative flex flex-col rounded-[28px] p-7 md:p-8 ${
                  hi
                    ? "bg-brand-strong text-white shadow-[0_8px_0_#0f3f94,0_40px_70px_-36px_rgba(26,95,214,0.7)] md:-translate-y-3"
                    : "bg-surface text-ink shadow-[0_6px_0_rgba(27,35,64,0.06),0_30px_60px_-40px_rgba(27,35,64,0.5)] ring-1 ring-ink/6"
                }`}
              >
                {hi && (
                  <span className="sticker-wobble absolute -top-4 right-6 rotate-[8deg] rounded-xl bg-accent px-3.5 py-1.5 font-display text-sm font-bold text-ink shadow-[0_3px_0_#c9921a]">
                    Most popular
                  </span>
                )}
                <h3 className="font-display text-h3 font-semibold">{p.name}</h3>
                <p className="mt-4 flex items-baseline gap-2">
                  <span className="font-display text-[clamp(2.25rem,1.8rem+1.5vw,3rem)] leading-none font-bold">{p.price}</span>
                  <span className={hi ? "text-white/80" : "text-muted"}>{p.per}</span>
                </p>
                <ul className="mt-6 space-y-3">
                  {p.points.map((pt) => (
                    <li key={pt} className={`flex gap-3 ${hi ? "text-white/95" : "text-ink/85"}`}>
                      <Check light={hi} />
                      {pt}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-8">
                  <MarketingButton href="/pricing" variant={hi ? "sun" : "secondary"} className="w-full" wrapperClassName="w-full">
                    See details<span className="sr-only"> for the {p.name.toLowerCase()}</span>
                  </MarketingButton>
                </div>
              </li>
            );
          })}
        </Reveal>
        <p className="mt-6 text-center text-sm text-muted">Sample prices, final pricing coming soon.</p>
      </div>
    </section>
  );
}
