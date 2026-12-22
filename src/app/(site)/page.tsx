import type { Metadata } from "next";
import { brand } from "@/config/brand";
import { AtAGlance } from "@/components/marketing/at-a-glance";
import { BookCover } from "@/components/marketing/book-cover";
import { BoardsTicker } from "@/components/marketing/boards-ticker";
import { ChapterBreak } from "@/components/marketing/chapter-break";
import { Faq } from "@/components/marketing/faq";
import { FinalCta } from "@/components/marketing/final-cta";
import { FeaturedCourses } from "@/components/marketing/featured-courses";
import { Hero, HERO_SUB } from "@/components/marketing/hero";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { Journey } from "@/components/marketing/journey";
import { PricingPreview } from "@/components/marketing/pricing-preview";
import { StoryWorld } from "@/components/marketing/story-world";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { Subjects } from "@/components/marketing/subjects";

export const metadata: Metadata = {
  title: { absolute: `${brand.name}: Economics, Business & Accounting for IGCSE, A Level, IB and AP` },
  description: HERO_SUB,
};

/**
 * The homepage as one illustrated story in five chapters, opening on a
 * closed storybook (BookCover) and closing it again at the end (see
 * components/marketing/planet/story.ts). One 3D world sits behind every
 * section; chapter breaks carry the camera between its places. Night
 * chapters switch the page palette with data-tone so text stays readable.
 */
export default function Home() {
  const free = isFreeEnrolment();
  return (
    <StoryWorld>
      <div data-seg="0" data-tone="day">
        <BookCover />
        <Hero />
        <Journey />
      </div>

      <ChapterBreak seg={1} numeral="II" title="Among the *s*tars" line="Every syllabus is a world of its own." tone="night" long />
      <div data-seg="2" data-tone="night">
        <Subjects />
      </div>

      <ChapterBreak seg={3} numeral="III" title="The whispering *f*orest" line="Follow the path, one small step at a time." tone="night" long />
      <div data-seg="4" data-tone="night">
        <HowItWorks />
        <FeaturedCourses />
      </div>

      <ChapterBreak seg={5} numeral="IV" title="First *l*ight" line="Every syllabus, every topic, ready when you are." tone="day" />
      <div data-seg="6" data-tone="day">
        <AtAGlance />
        <BoardsTicker />
        {!free && <PricingPreview />}
        <Faq free={free} />
      </div>

      <ChapterBreak seg={7} numeral="V" title="The last *p*age" line="…is where your own story begins." tone="night" />
      <div data-seg="8" data-tone="night">
        <FinalCta />
      </div>
    </StoryWorld>
  );
}
