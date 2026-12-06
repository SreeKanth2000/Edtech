import type { Metadata } from "next";
import { brand } from "@/config/brand";
import { BoardsTicker } from "@/components/marketing/boards-ticker";
import { Faq } from "@/components/marketing/faq";
import { FinalCta } from "@/components/marketing/final-cta";
import { FeaturedCourses } from "@/components/marketing/featured-courses";
import { Hero, HERO_SUB } from "@/components/marketing/hero";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { Journey } from "@/components/marketing/journey";
import { PlanetWorld } from "@/components/marketing/planet-world";
import { PricingPreview } from "@/components/marketing/pricing-preview";
import { Subjects } from "@/components/marketing/subjects";

export const metadata: Metadata = {
  title: { absolute: `${brand.name}: Online courses for Class 1 to 12 (CBSE, ICSE, State)` },
  description: HERO_SUB,
};

/** The homepage (Milestone 2 spec). Sections are added step by step. */
export default function Home() {
  return (
    <>
      {/* The 3D planet lives behind the hero and journey; later sections sit on opaque paper so its render loop can pause. */}
      <PlanetWorld>
        <Hero />
        <Journey />
      </PlanetWorld>
      <Subjects />
      <HowItWorks />
      <FeaturedCourses />
      <BoardsTicker />
      <PricingPreview />
      <Faq />
      <FinalCta />
    </>
  );
}
