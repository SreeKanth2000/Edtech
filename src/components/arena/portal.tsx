"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

const KEY = "arena-portal";
const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The way into Brain Arena: a portal opens from the exact point you clicked, fills the screen,
 * and the arena world then grows out of that same point (see ArenaEnter).
 */
export function PortalLink({ href = "/arena", className, children }: { href?: string; className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || reduce()) return;
        e.preventDefault();
        const x = e.clientX || window.innerWidth / 2;
        const y = e.clientY || window.innerHeight / 2;
        sessionStorage.setItem(KEY, JSON.stringify({ x, y, at: Date.now() }));
        const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
        const el = document.createElement("div");
        el.setAttribute("aria-hidden", "true");
        el.className = "arena-portal";
        el.style.cssText = `position:fixed;inset:0;z-index:90;pointer-events:none;clip-path:circle(0px at ${x}px ${y}px)`;
        document.body.appendChild(el);
        router.prefetch(href);
        el.animate([{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${r}px at ${x}px ${y}px)` }], {
          duration: 520,
          easing: "cubic-bezier(0.77, 0, 0.175, 1)",
          fill: "forwards",
        }).onfinish = () => {
          router.push(href);
          setTimeout(() => el.remove(), 900);
        };
      }}
    >
      {children}
    </Link>
  );
}

/** Plays the arrival: the world opens from the portal point, then the zones settle in. */
export function ArenaEnter({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const raw = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!raw || !ref.current || reduce()) return;
    const { x, y, at } = JSON.parse(raw) as { x: number; y: number; at: number };
    if (Date.now() - at > 5000) return;
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    ref.current.animate(
      [
        { clipPath: `circle(${r * 0.04}px at ${x}px ${y}px)`, transform: "scale(1.06)" },
        { clipPath: `circle(${r}px at ${x}px ${y}px)`, transform: "scale(1)" },
      ],
      { duration: 700, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
    );
    document.querySelectorAll(".arena-portal").forEach((p) => (p as HTMLElement).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, fill: "forwards" }));
  }, []);
  return (
    <div ref={ref} className="arena-world min-h-dvh">
      {children}
    </div>
  );
}
