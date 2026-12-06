"use client";

import { useEffect, useState } from "react";
import { ambientSound } from "./ambient-sound";

/**
 * Sound toggle: three small bars that dance like an equaliser while sound is
 * on. Off by default and never autoplays: if the visitor turned it on earlier
 * in this session, it shows as "on" and starts at their next click or key
 * press (browsers only allow audio after a gesture).
 */
export function SoundToggle({ className = "" }: { className?: string }) {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const sound = ambientSound();
    const off = sound.subscribe(setOn);
    if (!sound.on && sound.remembered()) {
      setOn(true);
      const resume = (e: Event) => {
        // The toggle's own click handles itself.
        if ((e.target as Element | null)?.closest?.("[data-sound-toggle]")) return;
        sound.start();
        cleanup();
      };
      const cleanup = () => {
        window.removeEventListener("pointerdown", resume);
        window.removeEventListener("keydown", resume);
      };
      window.addEventListener("pointerdown", resume);
      window.addEventListener("keydown", resume);
      return () => {
        off();
        cleanup();
      };
    }
    setOn(sound.on);
    return () => {
      off();
    };
  }, []);

  return (
    <button
      type="button"
      data-sound-toggle
      aria-pressed={on}
      aria-label={on ? "Turn ambient sound off" : "Turn ambient sound on"}
      title={on ? "Sound on" : "Sound off"}
      onClick={() => {
        const sound = ambientSound();
        // Remembered "on" but not started yet: this click starts it.
        if (on && !sound.on) sound.start();
        else sound.toggle();
      }}
      className={`grid size-11 place-items-center rounded-full text-ink transition hover:bg-ink/6 ${className}`}
    >
      <span aria-hidden className={`sound-bars flex h-4 items-end gap-[3px] ${on ? "is-on" : ""}`}>
        <span />
        <span />
        <span />
      </span>
    </button>
  );
}
