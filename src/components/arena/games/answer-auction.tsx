"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { sfx } from "../engine/sound";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { rival, Scoreline } from "./h2h";
import { useDeck } from "./use-deck";

const START = 1000;
const ROUNDS = 8;

/**
 * Bet on what you know. See the question, stake coins on getting it right, then see the options:
 * right wins your stake, wrong loses it. Your rival bets too. Most coins after eight questions wins.
 */
export default function AnswerAuction(p: GameProps) {
  const uid = useId();
  const deck = useDeck(p, () => adaptTo(["mcq"], p.items, p.rnd));
  const bot = useMemo(() => rival(p.rnd), [p.rnd]);
  const wallets = useRef({ you: START, them: START });
  const [shown, setShown] = useState({ you: START, them: START });
  const [bid, setBid] = useState(100);
  const [locked, setLocked] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => p.round.setup({}), [p.round]);

  const item = deck.current;
  if (!item) return null;
  const max = Math.max(50, shown.you);

  const place = () => {
    sfx("coin");
    setLocked(Math.min(bid, max));
  };
  const pick = async (a: string, el: HTMLElement) => {
    if (locked === null || reveal) return;
    const v = await answer(p, item, a, el, { loseLife: false, base: Math.max(50, Math.round(locked / 2)) });
    // The rival's bet on the same question.
    const theirBid = Math.min(wallets.current.them, 50 * Math.ceil(p.rnd() * 6));
    const theyGot = bot.knows(item);
    wallets.current.you += v.correct ? locked : -locked;
    wallets.current.them += theyGot ? theirBid : -theirBid;
    setShown({ ...wallets.current });
    setNote(`${v.correct ? `You won ${locked}` : `You lost ${locked}`}. Your rival bet ${theirBid} and ${theyGot ? "won" : "lost"}.`);
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      const round = n + 1;
      setReveal(null);
      setLocked(null);
      setN(round);
      setBid(Math.min(100, Math.max(50, wallets.current.you)));
      if (round >= ROUNDS || wallets.current.you <= 0) p.round.finish({ won: wallets.current.you > wallets.current.them });
      else deck.next();
    }, 1400);
  };

  return (
    <div className="space-y-4">
      <Scoreline you={shown.you} them={shown.them} youLabel="Your coins" themLabel="Rival's coins" />
      <div key={deck.key} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
        <p className="text-sm font-semibold text-muted">
          Question {Math.min(n + 1, ROUNDS)} of {ROUNDS}
        </p>
        <Prompt item={item} />
        {locked === null ? (
          <div className="space-y-3 rounded-2xl bg-bg p-4">
            <label htmlFor={`${uid}-bid`} className="flex items-baseline justify-between font-semibold text-ink">
              How sure are you? Stake <span className="font-display text-2xl tabular-nums text-brand-strong">{Math.min(bid, max)}</span>
            </label>
            <input id={`${uid}-bid`} type="range" min={50} max={max} step={50} value={Math.min(bid, max)} onChange={(e) => setBid(Number(e.target.value))} className="w-full accent-[var(--color-brand)]" />
            <button type="button" onClick={place} className="arena-btn rounded-full bg-accent px-6 py-2.5 font-display text-lg text-ink">
              Place bet, show the options
            </button>
          </div>
        ) : (
          <>
            <p className="text-sm font-semibold text-muted">Staked {locked}</p>
            <Choices key={deck.key} item={item} rnd={p.rnd} onPick={pick} reveal={reveal} />
          </>
        )}
        {note && reveal && <p className="text-center font-semibold text-ink" aria-live="polite">{note}</p>}
      </div>
    </div>
  );
}
