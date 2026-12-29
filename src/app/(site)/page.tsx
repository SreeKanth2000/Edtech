import type { Metadata } from "next";
import { brand } from "@/config/brand";
import { AtAGlance } from "@/components/marketing/at-a-glance";
import { BookCover } from "@/components/marketing/book-cover";
import { BoardsTicker } from "@/components/marketing/boards-ticker";
import { ChapterBreak } from "@/components/marketing/chapter-break";
import { Faq } from "@/components/marketing/faq";
import { FinalCta } from "@/components/marketing/final-cta";
import { Hero, HERO_SUB } from "@/components/marketing/hero";
import { Journey } from "@/components/marketing/journey";
import { PricingPreview } from "@/components/marketing/pricing-preview";
import { StoryWorld } from "@/components/marketing/story-world";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { Subjects } from "@/components/marketing/subjects";
import { StudentReviews } from "@/components/marketing/student-reviews";
import { faqSections } from "@/lib/faq";
import { getMenu } from "@/lib/programmes";
import { isAiConfigured } from "@/lib/ai";
import { isAiGeneration } from "@/lib/ai-mode";

/** The programmes, reviews and FAQ come from D1; refreshed hourly and whenever the catalogue changes. */
export const revalidate = 3600;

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
export default async function Home() {
  const free = isFreeEnrolment();
  const programmes = await getMenu();
  const faq = faqSections({ programmes, free, ai: isAiGeneration() && isAiConfigured() }).flatMap((s) => s.items.filter((x) => x.home));
  return (
    <StoryWorld>
      <div data-seg="0" data-tone="day">
        <BookCover />
        <Hero />
        <Journey />
      </div>

      <ChapterBreak seg={1} numeral="II" title="Among the *s*tars" line="Every syllabus is a world of its own." tone="night" long />
      <div data-seg="2" data-tone="night">
        <Subjects programmes={programmes} />
      </div>

      <ChapterBreak seg={3} numeral="III" title="The whispering *f*orest" line="Follow the path, one small step at a time." tone="night" long />
      <div data-seg="4" data-tone="night">
        <StudentReviews programmes={programmes} free={free} ai={isAiGeneration() && isAiConfigured()} />
      </div>

      <ChapterBreak seg={5} numeral="IV" title="First *l*ight" line="Every syllabus, every topic, ready when you are." tone="day" />
      <div data-seg="6" data-tone="day">
        <AtAGlance programmes={programmes} />
        <BoardsTicker />
        {!free && <PricingPreview />}
        <Faq items={faq} />
      </div>

      <ChapterBreak seg={7} numeral="V" title="The last *p*age" line="…is where your own story begins." tone="night" />
      <div data-seg="8" data-tone="night">
        <FinalCta />
      </div>
    </StoryWorld>
  );
}
