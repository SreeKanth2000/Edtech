"use client";

/**
 * Brain Arena's sound: every effect and the ambient music are synthesised with Web Audio, so
 * nothing downloads. Off by default; the choice is remembered on the device.
 */
const KEY = "arena-sound";
type Listener = (on: boolean) => void;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let on = false;
const listeners = new Set<Listener>();

if (typeof window !== "undefined") on = localStorage.getItem(KEY) === "on";

function audio() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export const soundOn = () => on;
export function subscribeSound(l: Listener) {
  listeners.add(l);
  return () => void listeners.delete(l);
}
export function setSound(next: boolean) {
  on = next;
  localStorage.setItem(KEY, next ? "on" : "off");
  listeners.forEach((l) => l(on));
  if (next) {
    audio();
    startMusic();
  } else stopMusic();
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.25, to?: number) {
  const a = audio();
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master!);
  o.start(at);
  o.stop(at + dur + 0.02);
}

const NOTE = (n: number) => 440 * 2 ** ((n - 69) / 12);

export type Sfx = "right" | "wrong" | "combo" | "tick" | "win" | "lose" | "tap" | "coin" | "level" | "buzz" | "flip" | "whoosh";

/** Plays an effect. `level` raises the pitch (combo streaks climb). */
export function sfx(name: Sfx, level = 0) {
  if (!on || typeof window === "undefined") return;
  const a = audio();
  const t = a.currentTime;
  switch (name) {
    case "right": {
      const base = 76 + Math.min(level, 8);
      tone(NOTE(base), t, 0.12, "triangle", 0.22);
      tone(NOTE(base + 7), t + 0.07, 0.18, "triangle", 0.2);
      break;
    }
    case "combo":
      [0, 4, 7, 12].forEach((s, i) => tone(NOTE(79 + Math.min(level, 6) + s), t + i * 0.05, 0.14, "triangle", 0.16));
      break;
    case "wrong":
      tone(196, t, 0.22, "sawtooth", 0.08, 120);
      break;
    case "tick":
      tone(1400, t, 0.04, "square", 0.04);
      break;
    case "tap":
      tone(900, t, 0.05, "sine", 0.08);
      break;
    case "flip":
      tone(500, t, 0.07, "triangle", 0.08, 800);
      break;
    case "coin":
      tone(NOTE(88), t, 0.06, "square", 0.06);
      tone(NOTE(95), t + 0.06, 0.12, "square", 0.06);
      break;
    case "buzz":
      tone(220, t, 0.25, "square", 0.1);
      break;
    case "whoosh":
      tone(300, t, 0.35, "sine", 0.06, 1200);
      break;
    case "win":
      [72, 76, 79, 84, 88].forEach((n, i) => tone(NOTE(n), t + i * 0.09, 0.3, "triangle", 0.18));
      break;
    case "level":
      [67, 72, 76, 79, 84, 91].forEach((n, i) => tone(NOTE(n), t + i * 0.07, 0.35, "triangle", 0.16));
      break;
    case "lose":
      [67, 63, 60].forEach((n, i) => tone(NOTE(n), t + i * 0.16, 0.3, "sine", 0.14));
      break;
  }
}

/** A soft, slow ambient loop: a warm pad and a sparse pentatonic melody. */
function startMusic() {
  if (musicTimer || !on) return;
  const a = audio();
  musicGain = a.createGain();
  musicGain.gain.value = 0.0001;
  musicGain.gain.exponentialRampToValueAtTime(0.12, a.currentTime + 2);
  const filter = a.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1400;
  musicGain.connect(filter).connect(master!);
  const chords = [
    [57, 64, 69],
    [53, 60, 65],
    [55, 62, 67],
    [52, 59, 64],
  ];
  const scale = [69, 72, 74, 76, 79, 81];
  let bar = 0;
  const play = () => {
    if (!on || !musicGain) return;
    const now = a.currentTime;
    for (const n of chords[bar % chords.length]) {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = "sine";
      o.frequency.value = NOTE(n);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.18, now + 1);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 3.9);
      o.connect(g).connect(musicGain);
      o.start(now);
      o.stop(now + 4);
    }
    for (let k = 0; k < 3; k++) {
      if (Math.random() < 0.55) {
        const o = a.createOscillator();
        const g = a.createGain();
        const at = now + 0.4 + k * 1.2;
        o.type = "triangle";
        o.frequency.value = NOTE(scale[Math.floor(Math.random() * scale.length)]);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(0.08, at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.9);
        o.connect(g).connect(musicGain);
        o.start(at);
        o.stop(at + 1);
      }
    }
    bar += 1;
  };
  play();
  musicTimer = setInterval(play, 4000);
}

function stopMusic() {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
  if (musicGain && ctx) {
    const g = musicGain;
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
    setTimeout(() => g.disconnect(), 800);
  }
  musicGain = null;
}

/** Starts the music if sound was left on (call after a user gesture). */
export function resumeSound() {
  if (on) startMusic();
}
