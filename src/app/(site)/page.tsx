import type { Metadata } from "next";
import { brand } from "@/config/brand";
import { Hero, HERO_SUB } from "@/components/marketing/hero";
import { Journey } from "@/components/marketing/journey";
import { PlanetWorld } from "@/components/marketing/planet-world";

export const metadata: Metadata = {
  title: { absolute: `${brand.name}: Online courses for Class 1 to 12 (CBSE, ICSE, State)` },
  description: HERO_SUB,
};

/** The homepage (Milestone 2 spec). Sections are added step by step. */
export default function Home() {
  return (
    <PlanetWorld>
      <Hero />
      <Journey />
    </PlanetWorld>
  );
}
