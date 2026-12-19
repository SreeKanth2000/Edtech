"use client";

import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { inputClass } from "./ui";

/**
 * Password field with a show/hide toggle and, for new passwords, a strength
 * meter that fills segment by segment. The toggle keeps focus in the field.
 */
export function PasswordInput({ meter = false, ...props }: ComponentProps<"input"> & { meter?: boolean }) {
  const [shown, setShown] = useState(false);
  const [value, setValue] = useState("");
  const score = strength(value);

  return (
    <span className="block">
      <span className="relative block">
        <input
          {...props}
          type={shown ? "text" : "password"}
          data-revealed={shown ? "" : undefined}
          className={`${inputClass} pr-12`}
          onChange={(e) => {
            setValue(e.target.value);
            props.onChange?.(e);
          }}
        />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute inset-y-0 right-1 my-auto grid size-10 place-items-center rounded-lg text-muted transition-[color,scale] duration-[var(--dur-micro)] hover:text-ink active:scale-90"
        >
          <EyeIcon open={!shown} />
        </button>
      </span>
      {meter && (
        <span className="mt-2 flex items-center gap-2" aria-live="polite">
          <span className="grid flex-1 grid-cols-4 gap-1" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="h-1.5 overflow-hidden rounded-full bg-line">
                <span
                  className="block h-full origin-left rounded-full transition-[scale,background-color] duration-[var(--dur-panel)] ease-pop"
                  style={{
                    scale: i < score ? "1 1" : "0 1",
                    transitionDelay: `${i * 40}ms`,
                    background: ["var(--danger)", "var(--coral)", "var(--accent)", "var(--success)"][Math.max(score - 1, 0)],
                  }}
                />
              </span>
            ))}
          </span>
          <span className="w-16 text-right text-xs font-medium text-muted">{value ? ["Too short", "Weak", "Good", "Strong", "Great"][score] : ""}</span>
        </span>
      )}
    </span>
  );
}

function strength(v: string): number {
  if (v.length < 8) return 0;
  let s = 1;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++;
  if (/\d/.test(v)) s++;
  if (/[^A-Za-z0-9]/.test(v) || v.length >= 14) s++;
  return Math.min(s, 4);
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M4 20 20 4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={1}
        className="transition-[stroke-dashoffset] duration-[var(--dur-ui)] ease-out"
        style={{ strokeDashoffset: open ? 1 : 0 }}
      />
    </svg>
  );
}

/**
 * Submit button that morphs: label → spinner while the server works → tick
 * when it succeeded. The width is locked while busy so nothing jumps, and the
 * label crossfades with a small blur rather than popping.
 */
export function SubmitButton({
  pending,
  done = false,
  children,
  pendingLabel = "Please wait",
  className = "",
}: {
  pending: boolean;
  done?: boolean;
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  const state = done ? "done" : pending ? "busy" : "idle";
  return (
    <button
      type="submit"
      disabled={pending || done}
      aria-busy={pending}
      data-state={state}
      className={
        "group/submit relative inline-grid min-h-12 w-full place-items-center overflow-hidden rounded-xl px-5 font-display text-base font-semibold select-none " +
        "bg-brand-strong text-brand-ink shadow-[0_6px_16px_-8px_rgb(26_95_214/0.7)] " +
        "transition-[scale,background-color,filter] duration-[var(--dur-panel)] ease-pop hover:brightness-110 " +
        "active:scale-[0.97] active:duration-[var(--dur-press)] active:ease-out disabled:cursor-default " +
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-strong " +
        "data-[state=done]:bg-success " +
        className
      }
    >
      <Layer on={state === "idle"}>{children}</Layer>
      <Layer on={state === "busy"}>
        <span className="flex items-center gap-2.5">
          <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          {pendingLabel}
        </span>
      </Layer>
      <Layer on={state === "done"}>
        <svg viewBox="0 0 24 24" className="size-6" aria-label="Done">
          <path
            d="M5 12.5 10 17 19 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray={1}
            className="transition-[stroke-dashoffset] delay-150 duration-[var(--dur-panel)] ease-out"
            style={{ strokeDashoffset: state === "done" ? 0 : 1 }}
          />
        </svg>
      </Layer>
    </button>
  );
}

function Layer({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <span
      aria-hidden={!on}
      className={`[grid-area:1/1] transition-[opacity,translate,filter] duration-[var(--dur-ui)] ease-out ${
        on ? "translate-y-0 opacity-100 blur-0" : "pointer-events-none translate-y-2 opacity-0 blur-[2px]"
      }`}
    >
      {children}
    </span>
  );
}

/**
 * One-shot paper confetti from the top of the screen (celebrations only:
 * account created, results published). Canvas, ~1.6 s, then removes itself.
 * Nothing for reduced motion.
 */
export function Confetti({ fire }: { fire: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!fire || !canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = (canvas.width = window.innerWidth * dpr);
    const h = (canvas.height = window.innerHeight * dpr);
    const css = getComputedStyle(document.documentElement);
    const colors = ["--brand", "--accent", "--coral", "--mint"].map((v) => css.getPropertyValue(v).trim() || "#2f80ff");
    const pieces = Array.from({ length: 120 }, (_, i) => ({
      x: w * (0.5 + (Math.random() - 0.5) * 0.3),
      y: h * 0.35,
      vx: (Math.random() - 0.5) * 22 * dpr,
      vy: (-10 - Math.random() * 16) * dpr,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.35,
      s: (6 + Math.random() * 7) * dpr,
      c: colors[i % colors.length],
      tri: i % 3 === 0,
    }));
    const start = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (const p of pieces) {
        p.vy += 0.55 * dpr;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.max(0, t - 1.1) / 0.6);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.scale(1, Math.cos(p.r * 2.2));
        ctx.fillStyle = p.c;
        if (p.tri) {
          ctx.beginPath();
          ctx.moveTo(0, -p.s / 2);
          ctx.lineTo(p.s / 2, p.s / 2);
          ctx.lineTo(-p.s / 2, p.s / 2);
          ctx.fill();
        } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      if (t < 1.75) raf = requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [fire]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-50 size-full" />;
}

/**
 * The auth pages' companion: a folded-paper owl. Its eyes follow whatever you
 * are typing (toward the caret), it covers its eyes with its wings while a
 * password is hidden, peeks when you reveal it, shakes its head when the form
 * comes back with an error and hops when something succeeds. Watches the
 * nearest [data-owl-watch] container; decorative (aria-hidden).
 */
const LINES = {
  idle: "Hoot! Ready when you are.",
  look: "Mm-hmm, go on…",
  shy: "I'm not looking!",
  peek: "…okay, just one peek.",
  no: "Hmm, let's try that again.",
  yay: "Wonderful!",
} as const;

export function Owl({ className = "", talk = false }: { className?: string; talk?: boolean }) {
  const root = useRef<SVGSVGElement>(null);
  const id = useId().replace(/:/g, "");
  const [mood, setMood] = useState<"idle" | "look" | "shy" | "peek" | "no" | "yay">("idle");
  const look = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

  useEffect(() => {
    const svg = root.current;
    if (!svg) return;
    const scope = (svg.closest("[data-owl-scope]") as HTMLElement | null) ?? document.body;
    const pupils = svg.querySelectorAll<SVGElement>("[data-pupil]");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const measure = document.createElement("canvas").getContext("2d");
    let raf = 0;
    let moodTimer = 0;

    const aimAt = (el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) => {
      const r = el.getBoundingClientRect();
      const o = svg.getBoundingClientRect();
      let x = r.left + 16;
      // Look at the caret: measure the text before it in the field's own font.
      if (measure && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
        const cs = getComputedStyle(el);
        measure.font = `${cs.fontSize} ${cs.fontFamily}`;
        let caret: number | null = null;
        try {
          caret = el.selectionStart; // throws or is null for type=email/number
        } catch {}
        const text = el.value.slice(0, caret ?? el.value.length);
        x += Math.min(measure.measureText(text).width, r.width - 32);
      }
      const dx = x - (o.left + o.width / 2);
      const dy = r.top + r.height / 2 - (o.top + o.height * 0.42);
      const len = Math.hypot(dx, dy) || 1;
      look.current.tx = (dx / len) * Math.min(1, len / 240);
      look.current.ty = (dy / len) * Math.min(1, len / 240);
    };

    const syncMood = () => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement && scope.contains(el) && el.type === "password") return setMood("shy");
      if (el instanceof HTMLInputElement && scope.contains(el) && el.hasAttribute("data-revealed")) return setMood("peek");
      if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) && scope.contains(el)) {
        aimAt(el);
        return setMood("look");
      }
      look.current.tx = 0;
      look.current.ty = 0;
      setMood("idle");
    };

    const flash = (m: "no" | "yay") => {
      window.clearTimeout(moodTimer);
      setMood(m);
      moodTimer = window.setTimeout(syncMood, m === "yay" ? 1400 : 700);
    };

    // Messages from the form: an alert means "no", a status means "yay".
    const watch = new MutationObserver((records) => {
      for (const r of records)
        r.addedNodes.forEach((n) => {
          if (!(n instanceof HTMLElement)) return;
          const msg = n.matches("[role=alert], [role=status]") ? n : n.querySelector("[role=alert], [role=status]");
          if (msg) flash(msg.getAttribute("role") === "alert" ? "no" : "yay");
        });
    });
    watch.observe(scope, { childList: true, subtree: true });

    const onKey = () => requestAnimationFrame(syncMood);
    scope.addEventListener("focusin", syncMood);
    scope.addEventListener("focusout", onKey);
    scope.addEventListener("input", syncMood);
    scope.addEventListener("click", onKey);
    document.addEventListener("selectionchange", syncMood);

    // Eyes glide toward their target: critically damped, frame-rate independent.
    let last = performance.now();
    const tick = (now: number) => {
      const k = reduced ? 1 : 1 - Math.exp(-((now - last) / 1000) * 14);
      last = now;
      const l = look.current;
      l.x += (l.tx - l.x) * k;
      l.y += (l.ty - l.y) * k;
      pupils.forEach((p) => p.setAttribute("transform", `translate(${(l.x * 4.2).toFixed(2)} ${(l.y * 3.2).toFixed(2)})`));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(moodTimer);
      watch.disconnect();
      scope.removeEventListener("focusin", syncMood);
      scope.removeEventListener("focusout", onKey);
      scope.removeEventListener("input", syncMood);
      scope.removeEventListener("click", onKey);
      document.removeEventListener("selectionchange", syncMood);
    };
  }, []);

  const covered = mood === "shy";
  const peek = mood === "peek";

  return (
    <div aria-hidden className={`relative ${className}`}>
      {talk && (
        <p
          key={mood}
          className="pop-in absolute -top-3 left-[62%] z-10 w-max max-w-[13rem] rounded-2xl rounded-bl-sm bg-surface px-3.5 py-2 font-display text-sm font-semibold text-ink shadow-[0_10px_24px_-14px_rgb(27_35_64/0.5)] ring-1 ring-ink/8"
        >
          {LINES[mood]}
        </p>
      )}
    <svg ref={root} viewBox="0 0 160 170" data-mood={mood} className="owl size-full overflow-visible">
      <defs>
        <clipPath id={`${id}-body`}>
          <path d="M80 20c34 0 56 26 56 64v38c0 22-22 38-56 38s-56-16-56-38V84c0-38 22-64 56-64Z" />
        </clipPath>
      </defs>
      <g className="owl-body">
        {/* Ears */}
        <path d="M36 44 30 10l30 20Z" fill="#1a5fd6" />
        <path d="M124 44l6-34-30 20Z" fill="#1a5fd6" />
        {/* Body: folded paper, two tones */}
        <path d="M80 20c34 0 56 26 56 64v38c0 22-22 38-56 38s-56-16-56-38V84c0-38 22-64 56-64Z" fill="#2f80ff" />
        <g clipPath={`url(#${id}-body)`}>
          <path d="M80 20 136 84v80H80Z" fill="#1a5fd6" opacity="0.35" />
          {/* Belly */}
          <path d="M80 98c20 0 32 14 32 34s-14 30-32 30-32-10-32-30 12-34 32-34Z" fill="#fff6d8" />
          <path d="M66 118l6 5 6-5M82 118l6 5 6-5M74 132l6 5 6-5" fill="none" stroke="#ffc83d" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        {/* Eyes */}
        <g className="owl-eyes">
          <circle cx="56" cy="70" r="19" fill="#fffaf2" />
          <circle cx="104" cy="70" r="19" fill="#fffaf2" />
          <g data-pupil>
            <circle cx="56" cy="71" r="8.5" fill="#1b2340" />
            <circle cx="59" cy="67.5" r="2.6" fill="#fff" />
          </g>
          <g data-pupil>
            <circle cx="104" cy="71" r="8.5" fill="#1b2340" />
            <circle cx="107" cy="67.5" r="2.6" fill="#fff" />
          </g>
          {/* Happy eyes (on success) */}
          <path className="owl-happy" d="M45 72q11-12 22 0M93 72q11-12 22 0" fill="none" stroke="#1b2340" strokeWidth="4" strokeLinecap="round" />
        </g>
        {/* Beak */}
        <path d="M80 80l-8 6 8 10 8-10Z" fill="#ffc83d" />
      </g>
      {/* Wings: rest at the sides, rise to cover the eyes for passwords; one lifts a little to peek. */}
      <path
        className="owl-wing"
        d="M28 96c-14 8-18 30-8 44 10-4 20-14 24-30Z"
        fill="#1a5fd6"
        style={{
          transformOrigin: "30px 118px",
          translate: covered ? "28px -50px" : peek ? "26px -36px" : "0 0",
          rotate: covered ? "-58deg" : peek ? "-40deg" : "0deg",
          scale: covered || peek ? "1.2" : "1",
        }}
      />
      <path
        className="owl-wing"
        d="M132 96c14 8 18 30 8 44-10-4-20-14-24-30Z"
        fill="#1a5fd6"
        style={{
          transformOrigin: "130px 118px",
          translate: covered || peek ? "-28px -50px" : "0 0",
          rotate: covered || peek ? "58deg" : "0deg",
          scale: covered || peek ? "1.2" : "1",
        }}
      />
    </svg>
    </div>
  );
}
