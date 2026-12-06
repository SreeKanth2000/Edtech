import "lenis/dist/lenis.css";
import { SmoothScroll } from "@/components/marketing/smooth-scroll";

/**
 * Marketing pages (home, courses, pricing, legal…). Light theme only, per the
 * Milestone 2 brief: data-theme="light" keeps the light palette even when the
 * device is in dark mode. Heavy effects (smooth scroll, cursor, 3D) live here
 * only, never in the app areas.
 */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="light" className="min-h-dvh bg-bg text-ink">
      <SmoothScroll>{children}</SmoothScroll>
    </div>
  );
}
