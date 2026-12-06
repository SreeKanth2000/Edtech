import { notFound } from "next/navigation";
import { MarketingButton } from "@/components/marketing/button";

/** Placeholders for public pages built in Milestone 2 (catalogue and legal pages). */
const PAGES: Record<string, string> = {
  courses: "Courses",
  pricing: "Pricing",
  about: "About",
  contact: "Contact",
  faq: "FAQ",
  terms: "Terms of Use",
  privacy: "Privacy Policy",
  refunds: "Refund Policy",
};

export function generateStaticParams() {
  return Object.keys(PAGES).map((page) => ({ page }));
}

export const dynamicParams = false;

export default async function PlaceholderPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  const title = PAGES[page];
  if (!title) notFound();

  return (
    <section className="container-site pt-[clamp(140px,18vw,200px)] pb-24">
      <p className="font-display text-sm font-medium tracking-wide text-brand-strong uppercase">Coming soon</p>
      <h1 className="mt-3 font-display text-h2 font-semibold tracking-tight">{title}</h1>
      <p className="mt-4 max-w-xl text-body text-muted">This page is on its way. In the meantime, you can create a free account.</p>
      <div className="mt-8">
        <MarketingButton href="/signup">Start learning</MarketingButton>
      </div>
    </section>
  );
}
