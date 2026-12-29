import type { Metadata } from "next";
import { brand } from "@/config/brand";
import { FaqGroup } from "@/components/marketing/faq";
import { MarketingButton } from "@/components/marketing/button";
import { faqSections } from "@/lib/faq";
import { getMenu } from "@/lib/programmes";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { isAiConfigured } from "@/lib/ai";
import { isAiGeneration } from "@/lib/ai-mode";

export const metadata: Metadata = {
  title: "FAQ",
  description: `How ${brand.name} works: programmes and subjects, enrolling, batches, assignments and results, doubts, Brain Arena and your account.`,
};

export const revalidate = 3600;

export default async function FaqPage() {
  const sections = faqSections({ programmes: await getMenu(), free: isFreeEnrolment(), ai: isAiGeneration() && isAiConfigured() });
  return (
    <section className="container-site pt-[clamp(140px,18vw,200px)] pb-24">
      <p className="font-display text-sm font-medium tracking-wide text-brand-strong uppercase">FAQ</p>
      <h1 className="mt-3 font-display text-h2 font-semibold tracking-tight">Questions, answered.</h1>
      <p className="mt-4 max-w-2xl text-body text-muted">How {brand.name} works today, from choosing a course to getting your results.</p>

      <nav aria-label="FAQ topics" className="mt-8 flex flex-wrap gap-2">
        {sections.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="rounded-full bg-surface px-4 py-1.5 font-display text-sm font-semibold text-ink ring-1 ring-ink/10 transition-[background-color] duration-[var(--dur-ui)] hover:bg-brand/10">
            {s.title}
          </a>
        ))}
      </nav>

      <div className="mt-12 space-y-14">
        {sections.map((s) => (
          <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-28 grid gap-6 md:grid-cols-[minmax(0,16rem)_1fr]">
            <h2 id={`${s.id}-h`} className="font-display text-2xl font-semibold tracking-tight text-ink">
              {s.title}
            </h2>
            <FaqGroup items={s.items} />
          </section>
        ))}
      </div>

      <div className="mt-16 flex flex-wrap items-center gap-4">
        <MarketingButton href="/courses">Browse courses</MarketingButton>
        <MarketingButton href="/signup" variant="secondary">
          Create an account
        </MarketingButton>
      </div>
    </section>
  );
}
