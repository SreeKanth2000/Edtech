"use client";

import Link from "@/components/app-link";
import { usePathname, useRouter } from "next/navigation";
import { addTransitionType, startTransition, useEffect, useId, useRef, useState, useSyncExternalStore, ViewTransition } from "react";
import type { MenuProgramme } from "@/lib/programmes";
import { DUR, EASE, gsap, prefersReducedMotion, STAGGER } from "@/lib/motion";
import { useLenis } from "./smooth-scroll";

/* ---------- One shared open state for every trigger (header, hero) ---------- */

type State = { open: boolean; trigger: HTMLElement | null };
let state: State = { open: false, trigger: null };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const store = {
  subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
  get: () => state,
  toggle(trigger: HTMLElement) {
    state = state.open && state.trigger === trigger ? { open: false, trigger } : { open: true, trigger };
    emit();
  },
  close() {
    if (!state.open) return;
    state = { ...state, open: false };
    emit();
  },
};
const SERVER: State = { open: false, trigger: null };
const useMenuState = () => useSyncExternalStore(store.subscribe, store.get, () => SERVER);

export const COURSES_MENU_ID = "courses-menu";

/** Any button that opens the Courses menu (header item, hero button). */
export function CoursesMenuTrigger({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const { open, trigger } = useMenuState();
  const ref = useRef<HTMLButtonElement>(null);
  const mine = open && trigger === ref.current;
  return (
    <button
      ref={ref}
      type="button"
      aria-expanded={mine}
      aria-controls={COURSES_MENU_ID}
      aria-haspopup="true"
      data-courses-trigger
      onClick={(e) => store.toggle(e.currentTarget)}
      className={`group/trigger ${className}`}
    >
      {children}
      <svg viewBox="0 0 12 12" aria-hidden className="size-3 transition-transform duration-[var(--dur-ui)] ease-out group-aria-expanded/trigger:rotate-180">
        <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

/* ---------- The menu ---------- */

/**
 * Courses menu. On desktop a paper card unfolds from its top edge under the
 * button that opened it (rotateX -90° → 0°, springy settle, shadow growing in),
 * then the programmes slide in one after another. Choosing a programme opens its
 * subjects beneath it (and closes the previous one in the same beat, so the card
 * never jumps); a subject morphs into its page's title (React ViewTransition).
 * On phones it is a bottom sheet with the same stagger. Escape, an outside
 * click, the trigger again or navigating all close it, folding it back up.
 * Scrolling the page (or the trigger leaving the screen) closes the card too;
 * the sheet follows a downward swipe and closes past a threshold.
 */
export function CoursesMenu({ programmes }: { programmes: MenuProgramme[] }) {
  const { open, trigger } = useMenuState();
  const [mounted, setMounted] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const path = usePathname();
  const router = useRouter();
  const lenis = useLenis();
  const uid = useId();
  const tl = useRef<gsap.core.Timeline | null>(null);
  const sheet = useRef(false);

  // Navigating closes it.
  useEffect(() => store.close(), [path]);

  // Mount on open; unmount after the fold-away has played.
  useEffect(() => {
    if (open) {
      const phone = !window.matchMedia("(min-width: 1024px)").matches;
      sheet.current = phone;
      if (!phone && trigger) {
        const r = trigger.getBoundingClientRect();
        const width = Math.min(680, window.innerWidth - 32);
        const left = Math.max(16, Math.min(r.left + r.width / 2 - width / 2, window.innerWidth - width - 16));
        setPos({ top: r.bottom + 14, left, width });
      } else setPos(null);
      setMounted(true);
    } else if (mounted) {
      playClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, trigger]);

  // Opening animation, once the card is in the DOM.
  useEffect(() => {
    if (!open || !mounted || !card.current) return;
    const el = card.current;
    const items = el.querySelectorAll("[data-menu-row]");
    tl.current?.kill();
    if (sheet.current) lenis?.stop();
    if (prefersReducedMotion()) {
      tl.current = gsap.timeline().fromTo([el, backdrop.current], { opacity: 0 }, { opacity: 1, duration: DUR.fast, ease: EASE.out });
    } else if (sheet.current) {
      tl.current = gsap
        .timeline()
        .fromTo(backdrop.current, { opacity: 0 }, { opacity: 1, duration: DUR.panel, ease: EASE.out }, 0)
        .fromTo(el, { yPercent: 100 }, { yPercent: 0, duration: 0.5, ease: EASE.drawer }, 0)
        .fromTo(items, { y: 24, opacity: 0 }, { y: 0, opacity: 1, duration: DUR.base, ease: EASE.story, stagger: 0.07 }, 0.12);
    } else {
      tl.current = gsap
        .timeline()
        .fromTo(
          el,
          { rotationX: -88, opacity: 0, transformPerspective: 1300, transformOrigin: "50% 0%" },
          { rotationX: 0, opacity: 1, duration: 0.75, ease: "elastic.out(1, 0.75)" },
          0,
        )
        .fromTo(el, { opacity: 0 }, { opacity: 1, duration: DUR.micro, ease: EASE.out }, 0)
        .fromTo(shade.current, { opacity: 0, scaleY: 0.4 }, { opacity: 1, scaleY: 1, duration: 0.6, ease: EASE.out }, 0.05)
        .fromTo(items, { x: -14, opacity: 0 }, { x: 0, opacity: 1, duration: DUR.panel + 0.1, ease: EASE.out, stagger: 0.07 }, 0.18);
    }
    el.querySelector<HTMLElement>("[data-menu-row] button, [data-menu-row] a")?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mounted]);

  function playClose() {
    const el = card.current;
    const done = () => {
      if (el) gsap.set(el, { clearProps: "y" });
      setMounted(false);
      setActive(null);
      lenis?.start();
    };
    if (!el) return done();
    tl.current?.kill();
    if (prefersReducedMotion()) {
      tl.current = gsap.timeline({ onComplete: done }).to([el, backdrop.current], { opacity: 0, duration: DUR.micro });
    } else if (sheet.current) {
      tl.current = gsap
        .timeline({ onComplete: done })
        .to(el, { yPercent: 100, duration: 0.32, ease: EASE.out }, 0)
        .to(backdrop.current, { opacity: 0, duration: 0.28, ease: EASE.out }, 0);
    } else {
      // The unfold in reverse, faster (exits are quick).
      tl.current = gsap
        .timeline({ onComplete: done })
        .to(shade.current, { opacity: 0, duration: DUR.micro, ease: EASE.out }, 0)
        .to(el, { rotationX: -80, opacity: 0, duration: 0.3, ease: EASE.inOut, transformOrigin: "50% 0%" }, 0);
    }
  }

  // Escape (focus back to the trigger) and outside clicks.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      store.close();
      trigger?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element;
      if (card.current?.contains(t) || t.closest("[data-courses-trigger]")) return;
      store.close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open, trigger]);

  // Desktop card: scrolling the page, or its trigger leaving the screen, folds it away.
  useEffect(() => {
    if (!open || !mounted || sheet.current) return;
    const start = lenis ? lenis.scroll : window.scrollY;
    const check = (y: number) => {
      if (Math.abs(y - start) > 24) store.close();
    };
    const offLenis = lenis?.on("scroll", (l) => check(l.scroll));
    const onNative = () => check(window.scrollY); // no Lenis (reduced motion, touch)
    window.addEventListener("scroll", onNative, { passive: true });
    let io: IntersectionObserver | undefined;
    if (trigger && "IntersectionObserver" in window) {
      io = new IntersectionObserver(([e]) => {
        if (e && !e.isIntersecting) store.close();
      });
      io.observe(trigger);
    }
    return () => {
      offLenis?.();
      window.removeEventListener("scroll", onNative);
      io?.disconnect();
    };
  }, [open, mounted, lenis, trigger]);

  // Phone sheet: drag it down from the top to close; a short drag springs back.
  useEffect(() => {
    const el = card.current;
    if (!open || !mounted || !sheet.current || !el) return;
    let startY = 0;
    let startT = 0;
    let dy = 0;
    let dragging = false;
    const onStart = (e: TouchEvent) => {
      dragging = el.scrollTop <= 0;
      startY = e.touches[0].clientY;
      startT = performance.now();
      dy = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!dragging) return;
      dy = e.touches[0].clientY - startY;
      if (dy <= 0) {
        // Swiping up: let the sheet's own list scroll.
        gsap.set(el, { y: 0 });
        return;
      }
      e.preventDefault();
      gsap.set(el, { y: dy });
      gsap.set(backdrop.current, { opacity: Math.max(0, 1 - dy / (el.offsetHeight || 1)) });
    };
    const onEnd = () => {
      if (!dragging || dy <= 0) return;
      dragging = false;
      const fast = dy / Math.max(performance.now() - startT, 1) > 0.6;
      if (dy > 90 || fast) store.close();
      else {
        gsap.to(el, { y: 0, duration: DUR.panel, ease: "back.out(1.6)" });
        gsap.to(backdrop.current, { opacity: 1, duration: DUR.fast, ease: EASE.out });
      }
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [open, mounted]);

  // Programme rows: the chosen one opens, the previous one closes in the same beat.
  const choose = (id: string) => {
    const next = active === id ? null : id;
    const root = card.current;
    if (!root) return setActive(next);
    const region = (pid: string | null) => (pid ? root.querySelector<HTMLElement>(`[data-subjects="${pid}"]`) : null);
    const reduced = prefersReducedMotion();
    const leaving = region(active);
    if (leaving) {
      gsap.to(leaving, { height: 0, opacity: 0, duration: reduced ? 0 : DUR.panel - 0.05, ease: EASE.inOut, onComplete: () => leaving.setAttribute("hidden", "") });
    }
    setActive(next);
    const entering = region(next);
    if (entering) {
      entering.removeAttribute("hidden");
      gsap.fromTo(entering, { height: 0, opacity: 0 }, { height: "auto", opacity: 1, duration: reduced ? 0 : DUR.panel, ease: EASE.inOut });
      if (!reduced) {
        gsap.fromTo(
          entering.querySelectorAll("[data-subject]"),
          { y: 12, opacity: 0 },
          { y: 0, opacity: 1, duration: DUR.panel, ease: EASE.out, stagger: STAGGER.card, delay: 0.08 },
        );
      }
    }
  };

  // A subject: close the menu and navigate in one transition, so its title morphs into the page.
  const go = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    startTransition(() => {
      addTransitionType("forward");
      state = { ...state, open: false };
      emit();
      setMounted(false);
      setActive(null);
      router.push(href);
    });
    lenis?.start();
  };

  if (!mounted) return null;

  return (
    <>
      {/* Phones: dimmed backdrop behind the sheet. */}
      <div ref={backdrop} aria-hidden className="fixed inset-0 z-[58] bg-[#1b2340]/35 lg:hidden" />
      <div
        ref={card}
        id={COURSES_MENU_ID}
        role={sheet.current ? "dialog" : "region"}
        aria-modal={sheet.current || undefined}
        aria-label="Courses"
        data-lenis-prevent
        style={pos ? { top: pos.top, left: pos.left, width: pos.width } : undefined}
        className={
          "fixed z-[59] overflow-y-auto overscroll-contain bg-surface text-ink will-change-transform " +
          (pos
            ? "max-h-[calc(100svh-110px)] rounded-[28px] ring-1 ring-ink/8"
            : "inset-x-0 bottom-0 max-h-[88svh] rounded-t-[28px] pb-[max(16px,env(safe-area-inset-bottom))]")
        }
      >
        {pos && (
          // The soft shadow grows in as the card unfolds (opacity and scale only).
          <div ref={shade} aria-hidden className="pointer-events-none absolute inset-0 -z-10 origin-top rounded-[28px] shadow-[0_40px_80px_-30px_rgb(27_35_64/0.45),0_12px_24px_-16px_rgb(27_35_64/0.3)]" />
        )}
        {!pos && <span aria-hidden className="mx-auto mt-3 mb-1 block h-1.5 w-12 rounded-full bg-ink/15" />}

        <div className="flex items-center justify-between px-6 pt-5 pb-2 lg:px-7">
          <p className="font-display text-sm font-semibold tracking-[0.16em] text-muted uppercase">Choose a programme</p>
          <Link href="/courses" onClick={() => store.close()} className="link-draw font-display text-sm font-semibold text-brand-strong">
            All courses
          </Link>
        </div>

        <ul className="px-3 pb-4 lg:px-4">
          {programmes.map((p) => {
            const isOpen = active === p.id;
            const regionId = `${uid}-${p.id}`;
            return (
              <li key={p.id} data-menu-row style={{ "--accent": p.accent } as React.CSSProperties}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={regionId}
                  onClick={() => choose(p.id)}
                  className={`group/row relative flex min-h-16 w-full items-center gap-4 rounded-2xl px-3 py-3 text-left transition-colors duration-[var(--dur-micro)] lg:px-4 ${
                    isOpen ? "bg-[color-mix(in_oklab,var(--accent)_16%,var(--surface))]" : "hover:bg-[color-mix(in_oklab,var(--accent)_9%,var(--surface))]"
                  }`}
                >
                  {/* Paper tab in the programme's colour: it tips and grows on hover. */}
                  <span
                    aria-hidden
                    className={`grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--accent)] font-display text-sm font-bold text-[#1b2340] shadow-[0_3px_0_0_rgb(27_35_64/0.15)] transition-[rotate,scale] duration-[var(--dur-panel)] ease-pop group-hover/row:-rotate-6 group-hover/row:scale-110 ${
                      isOpen ? "-rotate-6 scale-110" : ""
                    }`}
                  >
                    {p.name.replace(/[^A-Z]/g, "").slice(0, 2) || p.name.slice(0, 2)}
                  </span>
                  <span className="min-w-0 flex-1 transition-[translate] duration-[var(--dur-ui)] ease-out group-hover/row:translate-x-1">
                    <span className="block font-display text-xl leading-tight font-semibold">{p.name}</span>
                    <span className="block text-sm text-muted">{p.helper}</span>
                  </span>
                  <svg
                    viewBox="0 0 20 20"
                    aria-hidden
                    className={`size-5 shrink-0 text-muted transition-transform duration-[var(--dur-panel)] ease-pop ${isOpen ? "rotate-90 text-ink" : "group-hover/row:translate-x-1"}`}
                  >
                    <path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>

                <div id={regionId} data-subjects={p.id} role="region" aria-label={`${p.name} subjects`} hidden className="overflow-hidden">
                  <ul className="grid gap-2 px-2 pt-2 pb-3 sm:grid-cols-2 lg:pl-[4.5rem]">
                    {p.subjects.map((s) => (
                      <li key={s.id} data-subject>
                        <Link
                          href={s.href}
                          onClick={(e) => go(e, s.href)}
                          className="group/sub flex h-full flex-col gap-2 rounded-2xl bg-bg px-4 py-3 ring-1 ring-ink/6 transition-[translate,box-shadow] duration-[var(--dur-ui)] ease-out hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgb(27_35_64/0.45)] hover:ring-[var(--accent)] active:scale-[0.98]"
                        >
                          <span className="flex items-center justify-between gap-2">
                            <ViewTransition name={`subject-${p.id}-${s.id}`} share="morph">
                              <span className="font-display text-lg font-semibold">{s.name}</span>
                            </ViewTransition>
                            <span aria-hidden className="text-muted transition-transform duration-[var(--dur-ui)] group-hover/sub:translate-x-1">
                              →
                            </span>
                          </span>
                          <span className="flex flex-wrap gap-1.5">
                            {s.chips.map((c) => (
                              <span key={c.board + c.code} className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink/80 ring-1 ring-ink/10">
                                {c.board}
                                {c.code ? <span className="ml-1 font-normal text-muted tabular-nums">{c.code}</span> : null}
                              </span>
                            ))}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
