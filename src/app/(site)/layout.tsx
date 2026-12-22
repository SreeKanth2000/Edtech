import "lenis/dist/lenis.css";
import { Cursor } from "@/components/marketing/cursor";
import { Loader } from "@/components/marketing/loader";
import { PaperBurst } from "@/components/marketing/paper-burst";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { BOOT_SCRIPT } from "@/components/marketing/site-status";
import { SmoothScroll } from "@/components/marketing/smooth-scroll";
import { getCurrentUser, HOME_FOR_ROLE } from "@/lib/auth";
import { getMenu } from "@/lib/programmes";
import { isFreeEnrolment } from "@/lib/enrolment-mode";
import { PageTransition } from "@/components/page-transition";

/**
 * Marketing pages (home, courses, pricing, legal…). Light theme only, per the
 * Milestone 2 brief: data-theme="light" keeps the light palette even when the
 * device is in dark mode. Heavy effects (smooth scroll, loader, cursor, 3D)
 * live here only, never in the app areas.
 */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [user, programmes] = await Promise.all([getCurrentUser(), getMenu()]);
  const free = isFreeEnrolment();
  return (
    <div data-theme="light" className="min-h-dvh bg-bg text-ink">
      {/* Before first paint: decides the loader and motion flags (see BOOT_SCRIPT). */}
      <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      <a
        href="#main"
        className="sr-only z-[70] rounded-full bg-ink px-5 py-3 font-display text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <SmoothScroll>
        <Loader />
        <SiteHeader dashboardHref={user ? HOME_FOR_ROLE[user.role] : undefined} programmes={programmes} showPricing={!free} />
        <main id="main">
          <PageTransition>{children}</PageTransition>
        </main>
        <SiteFooter showPricing={!free} />
        <Cursor />
        <PaperBurst />
      </SmoothScroll>
    </div>
  );
}
