"use client";

import Link from "@/components/app-link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DUR, EASE, gsap, ScrollTrigger, useGSAP } from "@/lib/motion";
import type { MenuProgramme } from "@/lib/programmes";
import { MarketingButton } from "./button";
import { CoursesMenu, CoursesMenuTrigger } from "./courses-menu";
import { Logo } from "./logo";
import { useLenis } from "./smooth-scroll";
import { SoundToggle } from "./sound-toggle";

const LINKS = [
  { href: "/courses", label: "Courses" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

/**
 * Sticky header (spec §1): transparent over the hero; after 80 px it gains a
 * warm-white, blurred background with a soft shadow. Hides when scrolling down
 * fast, comes back on scroll up. Phones get a full-screen menu sheet.
 * `dashboardHref` is set when someone is signed in.
 */
export function SiteHeader({
  dashboardHref,
  programmes,
  showPricing = true,
}: {
  dashboardHref?: string;
  programmes: MenuProgramme[];
  /** Off while enrolment is free (FREE_ENROLMENT): there are no prices to show. */
  showPricing?: boolean;
}) {
  const links = showPricing ? LINKS : LINKS.filter((l) => l.href !== "/pricing");
  const bar = useRef<HTMLElement>(null);
  const [solid, setSolid] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useGSAP(() => {
    const hide = gsap.quickTo(bar.current, "yPercent", { duration: 0.35, ease: EASE.out });
    let hidden = false;
    const st = ScrollTrigger.create({
      start: 0,
      end: "max",
      onUpdate: (self) => {
        const y = self.scroll();
        setSolid(y > 80);
        const fastDown = self.direction === 1 && self.getVelocity() > 900 && y > 240;
        if (fastDown && !hidden) {
          hidden = true;
          hide(-110);
        } else if ((self.direction === -1 || y < 240) && hidden) {
          hidden = false;
          hide(0);
        }
      },
    });
    return () => st.kill();
  });

  return (
    <>
      <header
        ref={bar}
        className={`fixed inset-x-0 top-0 z-50 [view-transition-name:site-header] transition-[background-color,box-shadow,backdrop-filter] duration-300 ${
          solid ? "bg-bg/85 shadow-[0_8px_30px_-16px_rgba(27,35,64,0.35)] backdrop-blur-xl" : "bg-transparent"
        }`}
      >
        <div className="container-site flex h-[72px] items-center justify-between gap-4">
          <Link href="/" className="group rounded-xl" aria-label="Home">
            <Logo />
          </Link>

          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {links.map((l) => (
                <li key={l.href}>
                  {l.href === "/courses" ? (
                    <CoursesMenuTrigger className="link-draw mx-3 inline-flex items-center gap-1.5 py-1 font-display text-[17px] font-medium text-ink">
                      {l.label}
                    </CoursesMenuTrigger>
                  ) : (
                    <Link href={l.href} className="link-draw mx-3 py-1 font-display text-[17px] font-medium text-ink">
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-1 sm:gap-2">
            <SoundToggle />
            <div className="hidden items-center gap-3 lg:flex">
              {dashboardHref ? (
                <MarketingButton href={dashboardHref}>Go to dashboard</MarketingButton>
              ) : (
                <>
                  <Link href="/login" className="link-draw mx-2 py-1 font-display text-[17px] font-medium text-ink">
                    Log in
                  </Link>
                  <MarketingButton href="/signup">Start learning</MarketingButton>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label="Open menu"
              className="grid size-11 place-items-center rounded-full text-ink transition hover:bg-ink/6 lg:hidden"
            >
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
                <path d="M4 8h16M4 16h11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </header>
      <MenuSheet open={menuOpen} onClose={() => setMenuOpen(false)} dashboardHref={dashboardHref} links={links} />
      <CoursesMenu programmes={programmes} />
    </>
  );
}

/** Full-screen phone menu: big links stagger in; Escape or the close button closes it. */
function MenuSheet({
  open,
  onClose,
  dashboardHref,
  links,
}: {
  open: boolean;
  onClose: () => void;
  dashboardHref?: string;
  links: typeof LINKS;
}) {
  const root = useRef<HTMLDivElement>(null);
  const lenis = useLenis();
  const path = usePathname();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => closeRef.current(), [path]);

  useEffect(() => {
    if (!open) return;
    lenis?.stop();
    document.documentElement.style.overflow = "hidden";
    const opener = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => {
      lenis?.start();
      document.documentElement.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [open, lenis]);

  useGSAP(
    () => {
      if (!open) return;
      gsap.fromTo(root.current, { clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)", duration: DUR.base, ease: EASE.inOut });
      gsap.from("[data-menu-item]", { yPercent: 120, opacity: 0, duration: DUR.base, ease: EASE.out, stagger: 0.06, delay: 0.2 });
    },
    { scope: root, dependencies: [open] },
  );

  if (!open) return null;
  return (
    <div
      ref={root}
      id="site-menu"
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
      className="fixed inset-0 z-[60] flex flex-col bg-bg lg:hidden"
    >
      <div className="container-site flex h-[72px] items-center justify-between">
        <Logo />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="grid size-11 place-items-center rounded-full text-ink transition hover:bg-ink/6"
        >
          <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <nav aria-label="Menu" className="container-site flex flex-1 flex-col justify-center">
        <ul className="space-y-2">
          {links.map((l) => (
            <li key={l.href} className="overflow-hidden">
              <Link
                href={l.href}
                onClick={onClose}
                data-menu-item
                className="block py-2 font-display text-5xl font-semibold tracking-tight text-ink"
              >
                {l.label}
              </Link>
            </li>
          ))}
          {!dashboardHref && (
            <li className="overflow-hidden">
              <Link href="/login" onClick={onClose} data-menu-item className="block py-2 font-display text-5xl font-semibold tracking-tight text-muted">
                Log in
              </Link>
            </li>
          )}
        </ul>
      </nav>
      <div className="container-site pb-10">
        <div data-menu-item>
          <MarketingButton href={dashboardHref ?? "/signup"} size="lg" className="w-full" magnetic={false}>
            {dashboardHref ? "Go to dashboard" : "Start learning"}
          </MarketingButton>
        </div>
      </div>
    </div>
  );
}
