"use client";

import { useEffect, useState } from "react";
import { fmt, shuffle, type ContentType, type Item } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { Feedback, OrderPuzzle } from "./kit";

/**
 * Five locked doors, each with a different kind of lock: a choice, a true-or-false, a missing
 * word, a sum and a sequence. A wrong answer costs 15 seconds and changes the lock; a hint costs 20.
 */
const LOCKS: ContentType[] = ["mcq", "tf", "gap", "numeric", "order"];
const LOCK_NAME: Record<string, string> = { mcq: "Combination lock", tf: "Two-way switch", gap: "Word lock", numeric: "Keypad", order: "Sequence lock" };
const DOORS = 5;

function hintFor(i: Item, rnd: () => number): string {
  switch (i.type) {
    case "mcq": {
      const wrong = i.options.filter((_, k) => k !== i.answer);
      return `It isn't “${wrong[Math.floor(rnd() * wrong.length)]}”.`;
    }
    case "gap":
      return `The word starts with “${i.answer[0].toUpperCase()}” and has ${i.answer.length} letters.`;
    case "numeric": {
      const lo = Math.floor(i.answer * 0.5);
      const hi = Math.ceil(i.answer * 1.5);
      return `The answer is between ${fmt(Math.min(lo, hi))} and ${fmt(Math.max(lo, hi))}${i.unit ? ` (${i.unit})` : ""}.`;
    }
    case "order":
      return `The first step is “${i.steps[0]}”.`;
    case "tf":
      return "Look for the one word that makes it too strong or too weak: always, never, only, all.";
    default:
      return "";
  }
}

export default function EscapeRoom(p: GameProps) {
  const [pools] = useState(() => {
    const by = new Map<ContentType, Item[]>();
    for (const i of shuffle(p.items, p.rnd)) if (LOCKS.includes(i.type)) by.set(i.type, [...(by.get(i.type) ?? []), i]);
    return by;
  });
  // One door per kind of lock the content has, topped up from the kinds there are most of.
  const [doors] = useState(() => {
    const kinds = LOCKS.filter((t) => pools.get(t)?.length);
    const most = [...kinds].sort((a, b) => (pools.get(b)?.length ?? 0) - (pools.get(a)?.length ?? 0));
    const out = [...kinds];
    for (let k = 0; out.length < DOORS && most.length; k++) out.push(most[k % most.length]);
    return out.slice(0, DOORS);
  });
  const [used, setUsed] = useState<Record<string, number>>({});
  const [door, setDoor] = useState(0);
  const [verdict, setVerdict] = useState<{ correct: boolean; right: string; picked: string } | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => p.round.setup({ seconds: 300 }), [p.round]);

  const kind = doors[door];
  const pool = kind ? (pools.get(kind) ?? []) : [];
  const item = pool.length ? pool[(used[kind] ?? 0) % pool.length] : null;
  if (!kind || !item) return null;

  const tryLock = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { base: 250, loseLife: false });
    setVerdict({ ...v, picked: a });
    if (!v.correct) p.round.addTime(-15000);
  };
  const next = () => {
    const opened = verdict?.correct;
    setVerdict(null);
    setHint(null);
    if (p.round.s.phase !== "play") return;
    if (!opened) return setUsed((u) => ({ ...u, [kind]: (u[kind] ?? 0) + 1 }));
    setUsed((u) => ({ ...u, [kind]: (u[kind] ?? 0) + 1 }));
    if (door + 1 >= doors.length) {
      p.round.bonus(Math.round((p.round.s.left ?? 0) / 1000) * 5);
      p.round.finish({ won: true });
    } else setDoor(door + 1);
  };

  return (
    <div className="space-y-4">
      <ol className="arena-panel flex items-end justify-center gap-2 px-4 py-4 sm:gap-4" aria-label="Doors">
        {doors.map((d, k) => (
          <li key={k} className="flex flex-col items-center gap-1">
            <span className={`relative block h-14 w-10 overflow-hidden rounded-t-xl border-2 ${k < door ? "border-mint bg-mint/15" : k === door ? "border-brand bg-brand/10" : "border-line bg-bg"}`}>
              <span className="arena-door absolute inset-0 origin-left rounded-t-lg bg-surface" style={{ transform: k < door ? "scaleX(0.12)" : "scaleX(1)" }}>
                <span className="absolute top-1/2 right-1.5 h-1.5 w-1.5 rounded-full bg-ink/60" />
              </span>
            </span>
            <span className="text-[11px] font-semibold text-muted tabular-nums">{k < door ? "Open" : `Door ${k + 1}`}</span>
            <span className="sr-only">{LOCK_NAME[d]}</span>
          </li>
        ))}
      </ol>
      <div key={`${door}-${used[kind] ?? 0}`} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
        <p className="flex justify-between text-sm font-semibold text-muted">
          <span>
            Door {door + 1} of {doors.length}: {LOCK_NAME[kind]}
          </span>
          {!verdict && !hint && (
            <button
              type="button"
              onClick={() => {
                p.round.addTime(-20000);
                setHint(hintFor(item, p.rnd));
              }}
              className="arena-btn rounded-full border-2 border-line bg-surface px-3 py-0.5 text-sm text-ink"
            >
              Hint (−20 s)
            </button>
          )}
        </p>
        {hint && <p className="arena-unfold rounded-2xl bg-accent/15 p-3 text-sm text-ink">{hint}</p>}
        {item.type === "order" ? (
          <>
            <p className="text-balance font-display text-xl leading-snug text-ink">{item.prompt}</p>
            <OrderPuzzle steps={item.steps} rnd={p.rnd} onSubmit={tryLock} disabled={Boolean(verdict)} reveal={verdict ? item.steps : null} />
          </>
        ) : (
          <>
            <Prompt item={item} />
            <Choices item={item} rnd={p.rnd} onPick={tryLock} reveal={verdict ? { right: verdict.right, picked: verdict.picked } : null} disabled={Boolean(verdict)} />
          </>
        )}
        {verdict && (
          <div className="space-y-3">
            <Feedback good={verdict.correct} text={verdict.correct ? "Click. The door swings open." : `Locked. The answer was ${verdict.right}. 15 seconds lost, and the lock has changed.`} />
            <button type="button" autoFocus onClick={next} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
              {verdict.correct ? (door + 1 >= doors.length ? "Escape" : "Through the door") : "Try the new lock"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
