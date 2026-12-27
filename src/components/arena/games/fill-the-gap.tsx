"use client";

import { useEffect, useRef, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { useDeck } from "./use-deck";

/** Complete the sentence. Typing the word instead of picking it scores double. */
export default function FillTheGap(p: GameProps) {
  const deck = useDeck(p, () => adaptTo(["gap"], p.items, p.rnd).slice(0, 12));
  useEffect(() => p.round.setup({ seconds: 120 }), [p.round]);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const item = deck.current;
  useEffect(() => {
    if (typing) input.current?.focus();
  }, [typing, deck.key]);
  if (!item) return null;

  const go = async (a: string, el: HTMLElement, base: number) => {
    const v = await answer(p, item, a, el, { loseLife: false, base });
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      setReveal(null);
      setTyped("");
      if (deck.index + 1 >= deck.size) p.round.finish();
      else deck.next();
    }, v.correct ? 400 : 1200);
  };

  return (
    <div key={deck.key} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3 text-sm font-semibold text-muted">
        <span className="tabular-nums">
          Sentence {deck.index + 1} of {deck.size}
        </span>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" name="type-answers" checked={typing} onChange={(e) => setTyping(e.target.checked)} className="size-4 accent-brand" />
          Type answers (double points)
        </label>
      </div>
      <Prompt item={item} />
      {typing ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim() && input.current) go(typed, input.current, 200);
          }}
        >
          <label htmlFor="gap-typed" className="sr-only">
            The missing word
          </label>
          <input ref={input} id="gap-typed" name="gap" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={Boolean(reveal)} className="min-h-14 min-w-0 flex-1 rounded-2xl border-2 border-line bg-surface px-4 font-display text-xl text-ink outline-none focus:border-brand" />
          <button type="submit" disabled={!typed.trim() || Boolean(reveal)} className="arena-btn rounded-2xl bg-brand px-5 font-display text-lg text-white">
            Check
          </button>
          {reveal && <span className="arena-pop self-center text-sm font-semibold text-ink">{reveal.right}</span>}
        </form>
      ) : (
        <Choices item={item} rnd={p.rnd} onPick={(a, el) => go(a, el, 100)} reveal={reveal} />
      )}
    </div>
  );
}
