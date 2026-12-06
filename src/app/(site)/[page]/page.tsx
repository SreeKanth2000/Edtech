import Link from "next/link";
import { notFound } from "next/navigation";
import { brand } from "@/config/brand";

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
    <main className="mx-auto max-w-3xl px-5 py-16">
      <Link href="/" className="text-xl font-bold tracking-tight text-brand-strong">
        {brand.name}
      </Link>
      <h1 className="mt-10 text-4xl font-bold tracking-tight">{title}</h1>
      <p className="mt-4 text-muted">This page is coming in Milestone 2.</p>
    </main>
  );
}
