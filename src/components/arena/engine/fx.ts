"use client";

/**
 * Game feedback effects, built on the Web Animations API (transform and opacity only, so they stay
 * on the compositor). With reduced motion, bursts and shakes become a short colour pulse.
 */
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const COLORS = ["#2f80ff", "#ffc83d", "#ff6b5e", "#3dd6a3", "#c9a8ff"];

function layer() {
  let el = document.getElementById("arena-fx");
  if (!el) {
    el = document.createElement("div");
    el.id = "arena-fx";
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:80;overflow:hidden";
    document.body.appendChild(el);
  }
  return el;
}

function centre(target?: Element | null) {
  if (!target) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = target.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function pulse(target: Element | null | undefined, color: string) {
  if (!target) return;
  (target as HTMLElement).animate([{ boxShadow: `0 0 0 0 ${color}` }, { boxShadow: `0 0 0 6px transparent` }], { duration: 360, easing: EASE_OUT });
}

/** A burst of paper confetti from an element. `power` 1–4 grows with the combo. */
export function burst(target?: Element | null, power = 1) {
  if (typeof window === "undefined") return;
  if (reduced()) return pulse(target, "#3dd6a3");
  const { x, y } = centre(target);
  const host = layer();
  const n = Math.min(8 + power * 6, 32);
  for (let i = 0; i < n; i++) {
    const p = document.createElement("span");
    const size = 5 + Math.random() * 6;
    p.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size * 0.6}px;border-radius:2px;background:${COLORS[i % COLORS.length]};will-change:transform,opacity`;
    host.appendChild(p);
    const angle = (Math.PI * 2 * i) / n + Math.random() * 0.4;
    const dist = 50 + Math.random() * (50 + power * 25);
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    p.animate(
      [
        { transform: "translate(-50%,-50%) rotate(0deg) scale(1)", opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${Math.random() * 540}deg) scale(0.6)`, opacity: 0 },
      ],
      { duration: 650 + Math.random() * 250, easing: EASE_OUT },
    ).onfinish = () => p.remove();
  }
}

/** A short horizontal shake for a wrong answer. */
export function shake(target?: Element | null) {
  if (!target || typeof window === "undefined") return;
  if (reduced()) return pulse(target, "#ff6b5e");
  (target as HTMLElement).animate(
    [{ transform: "translateX(0)" }, { transform: "translateX(-8px)" }, { transform: "translateX(7px)" }, { transform: "translateX(-5px)" }, { transform: "translateX(3px)" }, { transform: "translateX(0)" }],
    { duration: 380, easing: "cubic-bezier(0.36, 0.07, 0.19, 0.97)" },
  );
}

/** Celebratory confetti falling across the screen (new best, badge, win). */
export function confetti(amount = 70) {
  if (typeof window === "undefined" || reduced()) return;
  const host = layer();
  const w = window.innerWidth;
  for (let i = 0; i < amount; i++) {
    const p = document.createElement("span");
    const size = 6 + Math.random() * 7;
    const x = Math.random() * w;
    p.style.cssText = `position:absolute;left:${x}px;top:-20px;width:${size}px;height:${size * 0.55}px;border-radius:2px;background:${COLORS[i % COLORS.length]};will-change:transform,opacity`;
    host.appendChild(p);
    const drift = (Math.random() - 0.5) * 220;
    const fall = window.innerHeight + 60;
    p.animate(
      [
        { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${drift}px, ${fall}px) rotate(${720 + Math.random() * 720}deg)`, opacity: 0.9 },
      ],
      { duration: 1800 + Math.random() * 1400, delay: Math.random() * 400, easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)" },
    ).onfinish = () => p.remove();
  }
}

/**
 * Flies small tokens (XP stars, coins) from one element into a HUD meter, then calls `land` as each
 * arrives so the meter can tick up. Reduced motion: lands at once.
 */
export function flyTo(from: Element | null, toSelector: string, count: number, kind: "xp" | "coin", land?: (i: number) => void) {
  const to = document.querySelector(toSelector);
  const n = Math.max(1, Math.min(count, 12));
  if (!from || !to || reduced()) {
    for (let i = 0; i < n; i++) land?.(i);
    return;
  }
  const a = centre(from);
  const b = centre(to);
  const host = layer();
  for (let i = 0; i < n; i++) {
    const p = document.createElement("span");
    p.style.cssText = `position:absolute;left:${a.x}px;top:${a.y}px;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:999px;display:grid;place-items:center;font:700 8px/1 var(--font-display);color:#1b2340;background:${kind === "coin" ? "#ffc83d" : "#86b6ff"};box-shadow:0 2px 6px rgb(0 0 0 / 0.25);will-change:transform,opacity`;
    p.textContent = kind === "coin" ? "" : "XP";
    if (kind === "coin") p.style.boxShadow = "inset 0 0 0 3px #e0a400, 0 2px 6px rgb(0 0 0 / 0.25)";
    host.appendChild(p);
    const mid = { x: (b.x - a.x) * 0.5 + (Math.random() - 0.5) * 120, y: Math.min(b.y - a.y, 0) * 0.5 - 80 - Math.random() * 60 };
    const anim = p.animate(
      [
        { transform: "translate(0,0) scale(0.6)", opacity: 0 },
        { transform: `translate(${mid.x}px, ${mid.y}px) scale(1.1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(0.5)`, opacity: 0.9 },
      ],
      { duration: 820, delay: i * 70, easing: "cubic-bezier(0.55, 0, 0.3, 1)", fill: "forwards" },
    );
    anim.onfinish = () => {
      p.remove();
      land?.(i);
      (to as HTMLElement).animate([{ transform: "scale(1)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 220, easing: EASE_OUT });
    };
  }
}
