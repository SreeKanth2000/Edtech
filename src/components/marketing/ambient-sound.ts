/**
 * Ambient sound (spec §1), generated with Web Audio: no file to download.
 * Soft pad chords through a gentle delay, plus the occasional paper rustle
 * (filtered noise). Off by default; it only ever starts from a user gesture.
 * The choice is remembered for the session.
 */
const STORAGE_KEY = "site-sound";
const VOLUME = 0.11;

// Cmaj9 → Am9 → Fmaj7 → G6sus, voiced low and soft (Hz).
const CHORDS = [
  [130.81, 196.0, 246.94, 293.66, 329.63],
  [110.0, 164.81, 196.0, 246.94, 261.63],
  [87.31, 174.61, 220.0, 261.63, 329.63],
  [98.0, 146.83, 196.0, 220.0, 293.66],
];
const CHORD_SECONDS = 7;

type Listener = (on: boolean) => void;

class AmbientSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timers: number[] = [];
  private listeners = new Set<Listener>();
  on = false;

  constructor() {
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (!this.ctx) return;
        if (document.hidden) void this.ctx.suspend();
        else if (this.on) void this.ctx.resume();
      });
    }
  }

  /** The remembered choice for this session (false if storage is unavailable). */
  remembered(): boolean {
    try {
      return sessionStorage.getItem(STORAGE_KEY) === "on";
    } catch {
      return false;
    }
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** Must be called from a user gesture (click / key press). */
  toggle() {
    if (this.on) this.stop();
    else this.start();
  }

  start() {
    if (this.on) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) this.build(new AC());
    const ctx = this.ctx!;
    void ctx.resume();
    const t = ctx.currentTime;
    this.master!.gain.cancelScheduledValues(t);
    this.master!.gain.setValueAtTime(this.master!.gain.value, t);
    this.master!.gain.linearRampToValueAtTime(VOLUME, t + 1.5); // fade in over 1.5 s
    this.loop();
    this.set(true);
  }

  stop() {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.master!.gain.cancelScheduledValues(t);
    this.master!.gain.setValueAtTime(this.master!.gain.value, t);
    this.master!.gain.linearRampToValueAtTime(0, t + 0.8);
    this.timers.forEach((id) => window.clearTimeout(id));
    this.timers = [];
    const ctx = this.ctx;
    this.timers.push(window.setTimeout(() => !this.on && void ctx.suspend(), 900));
    this.set(false);
  }

  private set(on: boolean) {
    this.on = on;
    try {
      sessionStorage.setItem(STORAGE_KEY, on ? "on" : "off");
    } catch {}
    this.listeners.forEach((l) => l(on));
  }

  private delayIn: AudioNode | null = null;
  private noise: AudioBuffer | null = null;

  private build(ctx: AudioContext) {
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // A soft feedback delay for space.
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.42;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    delay.connect(feedback).connect(delay);
    delay.connect(wet).connect(this.master);
    this.delayIn = delay;

    // One second of noise for the paper rustles.
    const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
  }

  private loop() {
    let index = 0;
    const playNext = () => {
      if (!this.on) return;
      this.chord(CHORDS[index % CHORDS.length]);
      index += 1;
      this.timers.push(window.setTimeout(playNext, CHORD_SECONDS * 1000));
    };
    playNext();
    const rustleLater = () => {
      if (!this.on) return;
      this.rustle();
      this.timers.push(window.setTimeout(rustleLater, 2500 + Math.random() * 4500));
    };
    this.timers.push(window.setTimeout(rustleLater, 1800));
  }

  /** A pad chord: detuned sine + triangle voices, slow swell and release, low-passed. */
  private chord(freqs: number[]) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const end = t + CHORD_SECONDS + 2.5;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    filter.Q.value = 0.4;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.16, t + 2.2);
    env.gain.setValueAtTime(0.16, t + CHORD_SECONDS - 0.5);
    env.gain.linearRampToValueAtTime(0, end);
    filter.connect(env);
    env.connect(this.master!);
    env.connect(this.delayIn!);

    freqs.forEach((f, i) => {
      for (const [type, detune] of [
        ["sine", -6],
        ["triangle", 7],
      ] as const) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f;
        osc.detune.value = detune + (i % 2 ? 3 : -3);
        const g = ctx.createGain();
        g.gain.value = type === "sine" ? 0.5 / freqs.length : 0.18 / freqs.length;
        osc.connect(g).connect(filter);
        osc.start(t);
        osc.stop(end + 0.1);
      }
    });
  }

  /** Gentle paper rustle: a short burst of band-passed noise. */
  private rustle() {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2500 + Math.random() * 3500;
    band.Q.value = 0.9;
    const g = ctx.createGain();
    const len = 0.25 + Math.random() * 0.35;
    g.gain.setValueAtTime(0, t);
    // A few crinkles inside one burst.
    for (let k = 0; k < 4; k++) {
      const at = t + (k / 4) * len;
      g.gain.linearRampToValueAtTime(0.02 + Math.random() * 0.03, at + 0.02);
      g.gain.linearRampToValueAtTime(0.004, at + len / 5);
    }
    g.gain.linearRampToValueAtTime(0, t + len);
    src.connect(band).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5, len + 0.05);
  }
}

let instance: AmbientSound | null = null;
export function ambientSound(): AmbientSound {
  instance ??= new AmbientSound();
  return instance;
}
