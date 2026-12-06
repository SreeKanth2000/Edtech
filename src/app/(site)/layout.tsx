import "lenis/dist/lenis.css";
import { Cursor } from "@/components/marketing/cursor";
import { Loader } from "@/components/marketing/loader";
import { PaperBurst } from "@/components/marketing/paper-burst";
import { BOOT_SCRIPT } from "@/components/marketing/site-status";
import { SmoothScroll } from "@/components/marketing/smooth-scroll";

/**
 * Marketing pages (home, courses, pricing, legal…). Light theme only, per the
 * Milestone 2 brief: data-theme="light" keeps the light palette even when the
 * device is in dark mode. Heavy effects (smooth scroll, loader, cursor, 3D)
 * live here only, never in the app areas.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="light" className="min-h-dvh bg-bg text-ink">
      {/* Before first paint: decides the loader and motion flags (see BOOT_SCRIPT). */}
      <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      <SmoothScroll>
        <Loader />
        {children}
        <Cursor />
        <PaperBurst />
      </SmoothScroll>
    </div>
  );
}
