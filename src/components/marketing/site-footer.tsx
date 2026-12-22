"use client";

import Link from "@/components/app-link";
import { useRef } from "react";
import { brand } from "@/config/brand";
import { gsap, ScrollTrigger, useGSAP } from "@/lib/motion";
import { Logo } from "./logo";
import { bootFlags } from "./site-status";

const COLUMNS = [
  {
    title: "Learn",
    links: [
      ["Courses", "/courses"],
      ["How it works", "/#how-it-works"],
      ["Pricing", "/pricing"],
    ],
  },
  {
    title: "Company",
    links: [
      ["About", "/about"],
      ["Contact", "/contact"],
      ["FAQ", "/#faq"],
    ],
  },
  {
    title: "Legal",
    links: [
      ["Terms", "/terms"],
      ["Privacy", "/privacy"],
      ["Refunds", "/refunds"],
    ],
  },
] as const;

/** Footer (spec §12). A small paper plane flies across the top border once when it enters view. */
export function SiteFooter({ showPricing = true }: { showPricing?: boolean }) {
  const root = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      const plane = root.current?.querySelector<HTMLElement>("[data-plane]");
      if (!plane || !bootFlags().motionOk) return;
      gsap.set(plane, { visibility: "visible", x: -60 });
      ScrollTrigger.create({
        trigger: root.current,
        start: "top 92%",
        once: true,
        onEnter: () => {
          const w = root.current!.clientWidth + 120;
          gsap
            .timeline()
            .to(plane, { x: w, duration: 3.2, ease: "power1.inOut" })
            .to(
              plane,
              {
                y: -18,
                rotation: -10,
                duration: 0.8,
                ease: "sine.inOut",
                yoyo: true,
                repeat: 3,
              },
              0,
            );
        },
      });
    },
    { scope: root },
  );

  return (
    <footer
      ref={root}
      className="relative z-10 overflow-hidden border-t-2 border-ink/8 bg-[#fffdf8]"
    >
      <span
        data-plane
        aria-hidden
        className="invisible absolute -top-0.5 left-0 -translate-y-1/2"
      >
        <svg viewBox="0 0 40 28" className="w-8">
          <path
            d="M0 14 40 0 26 28 18 17z"
            fill="#fff"
            stroke="#1b2340"
            strokeOpacity="0.25"
          />
          <path d="M18 17 40 0 14 22z" fill="#dfe8ff" />
        </svg>
      </span>
      <div className="container-site grid grid-cols-2 gap-x-6 gap-y-10 py-16 sm:grid-cols-3 md:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] md:py-20">
        <div className="col-span-full md:col-span-1">
          <Link
            href="/"
            aria-label={`${brand.name} home`}
            className="group inline-block rounded-lg"
          >
            <Logo />
          </Link>
          <p className="mt-4 max-w-xs text-muted">{brand.description}</p>
        </div>
        {COLUMNS.map((c) => ({ ...c, links: c.links.filter(([, href]) => showPricing || href !== "/pricing") })).map((col) => (
          <nav key={col.title} aria-label={col.title}>
            <p className="font-display text-sm font-semibold tracking-[0.12em] text-ink uppercase">
              {col.title}
            </p>
            <ul className="mt-4 space-y-3">
              {col.links.map(([label, href]) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="link-draw text-muted transition-colors hover:text-ink"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="container-site">
        <div className="flex flex-col gap-2 border-t-2 border-ink/6 py-6 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {brand.name}. {brand.notice}
          </p>
          <p>
            Need help?{" "}
            <a
              href={`mailto:${brand.supportEmail}`}
              className="link-draw font-semibold text-brand-strong"
            >
              {brand.supportEmail}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
