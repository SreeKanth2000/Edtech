"use client";

import { useEffect, useState } from "react";

/*
 * Writes a new reply out word by word as it appears. The whole text is laid
 * out from the start (the rest is invisible), so nothing below it jumps, and
 * screen readers get the full text at once. Reduced motion shows it straight away.
 */

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Typed({ text, animate, delayWords = 0 }: { text: string; animate: boolean; delayWords?: number }) {
  const words = text.split(/(\s+)/);
  const [shown, setShown] = useState(() => (animate && !reduced() ? 0 : words.length));

  useEffect(() => {
    if (shown >= words.length) return;
    // About 1.4 s for any length, at least 2 words a step.
    const step = Math.max(2, Math.ceil(words.length / 45));
    let id = 0;
    const start = window.setTimeout(() => {
      id = window.setInterval(() => {
        setShown((n) => {
          const next = Math.min(words.length, n + step);
          if (next >= words.length) window.clearInterval(id);
          return next;
        });
      }, 30);
    }, delayWords * 30);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(id);
    };
    // Runs once per new reply.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (shown >= words.length) return <>{text}</>;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.slice(0, shown).join("")}
        <span className="opacity-0">{words.slice(shown).join("")}</span>
      </span>
    </>
  );
}
