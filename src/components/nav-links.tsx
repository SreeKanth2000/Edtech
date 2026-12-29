"use client";

import Link from "@/components/app-link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";

export type NavItem = { href: string; label: string; count?: number };

/**
 * Area navigation. One highlight pill slides to the active item (transform
 * only, springy ease) instead of each item switching its own background.
 */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  // The first item is the area's root (e.g. /learn): exact match only.
  const isActive = (href: string, i: number) => (i === 0 ? path === href : path.startsWith(href));
  const list = useRef<HTMLUListElement>(null);
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number; ready: boolean } | null>(null);
  const activeIndex = items.findIndex((item, i) => isActive(item.href, i));

  useLayoutEffect(() => {
    const measure = () => {
      const el = list.current?.querySelector<HTMLElement>("[aria-current=page]");
      if (!el || !list.current) return setPill(null);
      setPill((p) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, ready: p !== null }));
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [activeIndex]);

  return (
    <nav aria-label="Main" className="overflow-x-auto px-3 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-x-visible lg:overflow-y-auto lg:px-3 lg:pb-3">
      <ul ref={list} className="relative flex gap-1 lg:flex-col">
        {pill && (
          <span
            aria-hidden
            className={`absolute top-0 left-0 rounded-xl bg-brand/10 ${pill.ready ? "transition-[translate,width,height] duration-[var(--dur-panel)] ease-pop" : ""}`}
            style={{ translate: `${pill.x}px ${pill.y}px`, width: pill.w, height: pill.h }}
          />
        )}
        {items.map((item, i) => (
          <li key={item.href} className="flex-none">
            <Link
              href={item.href}
              aria-current={isActive(item.href, i) ? "page" : undefined}
              className={`relative flex min-h-11 items-center rounded-xl px-3 text-sm font-medium whitespace-nowrap transition-[color,background-color,scale] duration-[var(--dur-micro)] active:scale-[0.97] ${
                isActive(item.href, i) ? "text-brand-strong" : "text-muted hover:bg-line/40 hover:text-ink"
              }`}
            >
              {item.label}
              {item.count ? (
                <span key={item.count} className="badge-pop ml-2 inline-flex min-w-5 items-center justify-center rounded-full bg-coral/25 px-1.5 text-xs font-semibold tabular-nums text-ink">
                  {item.count > 99 ? "99+" : item.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
