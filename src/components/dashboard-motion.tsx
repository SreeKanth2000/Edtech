"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A number that counts up to its value when it first appears (ease-out, 0.9 s,
 * starting after the card has risen in). The real value is in the HTML, so
 * without JavaScript or with reduced motion it simply shows.
 */
export function CountUp({ value, delay = 120 }: { value: number; delay?: number }) {
  const [shown, setShown] = useState(value);
  const done = useRef(false);

  useEffect(() => {
    if (done.current || value === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    done.current = true;
    let raf = 0;
    let start = 0;
    setShown(0);
    const timer = window.setTimeout(() => {
      const frame = (now: number) => {
        start ||= now;
        const t = Math.min((now - start) / 900, 1);
        // The house ease-out: fast start, long settle.
        setShown(Math.round(value * (1 - Math.pow(1 - t, 4))));
        if (t < 1) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [value, delay]);

  return <span className="tabular-nums">{shown}</span>;
}
