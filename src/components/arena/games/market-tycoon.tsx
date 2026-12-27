"use client";

import { useEffect, useRef, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { Feedback, money } from "./kit";

/**
 * An original board game. Roll, move, answer: a right answer earns $100 and lets you buy the firm
 * you land on. Land on your rival's firm and you pay rent (half if you answer right). The rival
 * plays its own turns. Richest after 12 rounds wins; net worth counts firms at their price.
 */
type Square = { name: string; kind: "start" | "firm" | "exam" | "tax"; price?: number; rent?: number; hue?: string };
const BOARD: Square[] = [
  { name: "Start", kind: "start" },
  { name: "Corner Café", kind: "firm", price: 120, rent: 40, hue: "var(--color-mint)" },
  { name: "Bike Hire", kind: "firm", price: 140, rent: 50, hue: "var(--color-mint)" },
  { name: "Exam hall", kind: "exam" },
  { name: "Print Shop", kind: "firm", price: 180, rent: 60, hue: "var(--color-accent)" },
  { name: "Bakery", kind: "firm", price: 200, rent: 70, hue: "var(--color-accent)" },
  { name: "Tax office", kind: "tax" },
  { name: "Gym", kind: "firm", price: 240, rent: 80, hue: "var(--color-brand)" },
  { name: "Cinema", kind: "firm", price: 260, rent: 90, hue: "var(--color-brand)" },
  { name: "Exam hall", kind: "exam" },
  { name: "Solar Farm", kind: "firm", price: 300, rent: 110, hue: "var(--color-coral)" },
  { name: "Tech Start-up", kind: "firm", price: 340, rent: 130, hue: "var(--color-coral)" },
];
// Positions round a 4 × 4 ring, clockwise from the top left.
const CELL: [number, number][] = [[1, 1], [1, 2], [1, 3], [1, 4], [2, 4], [3, 4], [4, 4], [4, 3], [4, 2], [4, 1], [3, 1], [2, 1]];
const ROUNDS = 12;
const START_CASH = 500;

type Who = "you" | "rival";
type Game = { pos: Record<Who, number>; cash: Record<Who, number>; owner: Record<number, Who>; round: number; log: string[] };

export default function MarketTycoon(p: GameProps) {
  const [deck] = useState(() => adaptTo(["mcq", "tf"], p.items, p.rnd));
  const [qi, setQi] = useState(0);
  const [g, setG] = useState<Game>({ pos: { you: 0, rival: 0 }, cash: { you: START_CASH, rival: START_CASH }, owner: {}, round: 1, log: [] });
  const [stage, setStage] = useState<"roll" | "question" | "buy" | "rival">("roll");
  const [dice, setDice] = useState<number | null>(null);
  const [result, setResult] = useState<{ right: string; picked: string; correct: boolean } | null>(null);
  const done = useRef(false);
  useEffect(() => p.round.setup({}), [p.round]);

  const item = deck[qi % Math.max(1, deck.length)];
  const here = BOARD[g.pos.you];
  const worth = (w: Who, s: Game) => s.cash[w] + Object.entries(s.owner).reduce((t, [k, o]) => t + (o === w ? (BOARD[Number(k)].price ?? 0) : 0), 0);

  const end = (s: Game) => {
    if (done.current) return;
    done.current = true;
    const mine = worth("you", s);
    p.round.bonus(Math.max(0, Math.round(mine / 5)));
    p.round.finish({ won: mine > worth("rival", s) });
  };

  const roll = () => {
    const d = 1 + Math.floor(p.rnd() * 6);
    setDice(d);
    setG((s) => {
      const to = (s.pos.you + d) % BOARD.length;
      const passed = s.pos.you + d >= BOARD.length;
      return { ...s, pos: { ...s.pos, you: to }, cash: { ...s.cash, you: s.cash.you + (passed ? 200 : 0) }, log: [`You rolled ${d}${passed ? " and passed Start (+$200)" : ""}.`, ...s.log].slice(0, 4) };
    });
    setStage("question");
  };

  const pick = async (a: string, el: HTMLElement) => {
    if (!item) return;
    const v = await answer(p, item, a, el, { base: 150, loseLife: false });
    setResult({ ...v, picked: a });
    setG((s) => {
      const sq = BOARD[s.pos.you];
      const cash = { ...s.cash };
      const log = [...s.log];
      if (v.correct) cash.you += 100;
      if (sq.kind === "exam" && v.correct) {
        cash.you += 100;
        log.unshift("Exam hall: a right answer pays double.");
      }
      if (sq.kind === "tax") {
        const tax = v.correct ? 50 : 100;
        cash.you -= tax;
        log.unshift(`Tax office: you paid ${money(tax)}.`);
      }
      if (sq.kind === "firm" && s.owner[s.pos.you] === "rival") {
        const rent = Math.round((sq.rent ?? 0) / (v.correct ? 2 : 1));
        cash.you -= rent;
        cash.rival += rent;
        log.unshift(`Rent to your rival: ${money(rent)}.`);
      }
      return { ...s, cash, log: log.slice(0, 4) };
    });
    setStage("buy");
  };

  const rivalTurn = (s: Game): Game => {
    const d = 1 + Math.floor(p.rnd() * 6);
    const to = (s.pos.rival + d) % BOARD.length;
    const cash = { ...s.cash };
    const owner = { ...s.owner };
    if (s.pos.rival + d >= BOARD.length) cash.rival += 200;
    const sq = BOARD[to];
    const right = p.rnd() < 0.65;
    if (right) cash.rival += sq.kind === "exam" ? 200 : 100;
    let note = `Rival rolled ${d}, landed on ${sq.name}`;
    if (sq.kind === "tax") cash.rival -= right ? 50 : 100;
    if (sq.kind === "firm") {
      if (owner[to] === "you") {
        const rent = Math.round((sq.rent ?? 0) / (right ? 2 : 1));
        cash.rival -= rent;
        cash.you += rent;
        note += ` and paid you ${money(rent)} rent`;
      } else if (!owner[to] && right && cash.rival - (sq.price ?? 0) >= 150) {
        cash.rival -= sq.price ?? 0;
        owner[to] = "rival";
        note += ` and bought it`;
      }
    }
    return { ...s, pos: { ...s.pos, rival: to }, cash, owner, log: [`${note}.`, ...s.log].slice(0, 4) };
  };

  const endTurn = (buy: boolean) => {
    setResult(null);
    setDice(null);
    setQi((q) => q + 1);
    if (p.round.s.phase !== "play") return;
    // Worked out here, not in a state updater: the rival's dice use the round's random.
    let s = g;
    const sq = BOARD[s.pos.you];
    if (buy && sq.kind === "firm" && !s.owner[s.pos.you] && s.cash.you >= (sq.price ?? 0)) {
      s = { ...s, cash: { ...s.cash, you: s.cash.you - (sq.price ?? 0) }, owner: { ...s.owner, [s.pos.you]: "you" }, log: [`You bought ${sq.name}.`, ...s.log].slice(0, 4) };
    }
    s = rivalTurn(s);
    if (s.round >= ROUNDS || s.cash.you < 0 || s.cash.rival < 0) {
      setG(s);
      return end(s);
    }
    setG({ ...s, round: s.round + 1 });
    setStage("roll");
  };

  const canBuy = stage === "buy" && result?.correct && here.kind === "firm" && !g.owner[g.pos.you] && g.cash.you >= (here.price ?? 0);

  return (
    <div className="space-y-4">
      <div className="arena-panel p-3 sm:p-5">
        <div className="mx-auto grid aspect-square w-full max-w-xl grid-cols-4 grid-rows-4 gap-1.5 sm:gap-2">
          {BOARD.map((sq, k) => {
            const [r, c] = CELL[k];
            const own = g.owner[k];
            return (
              <div key={k} style={{ gridRow: r, gridColumn: c }} className={`relative flex flex-col justify-between overflow-hidden rounded-xl border-2 bg-surface p-1.5 text-[10px] leading-tight sm:text-xs ${own === "you" ? "border-brand" : own === "rival" ? "border-coral" : "border-line"}`}>
                {sq.hue && <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: sq.hue }} aria-hidden />}
                <span className="mt-1 font-semibold text-ink">{sq.name}</span>
                <span className="text-muted tabular-nums">{sq.kind === "firm" ? (own ? `${own === "you" ? "Yours" : "Rival's"} · rent ${money(sq.rent ?? 0)}` : money(sq.price ?? 0)) : sq.kind === "start" ? "+$200" : sq.kind === "exam" ? "Double pay" : "Pay tax"}</span>
                <span className="absolute right-1 bottom-1 flex gap-0.5">
                  {g.pos.you === k && <span className="arena-token h-3 w-3 rounded-full bg-brand ring-2 ring-surface" title="You" />}
                  {g.pos.rival === k && <span className="arena-token h-3 w-3 rounded-full bg-coral ring-2 ring-surface" title="Rival" />}
                </span>
              </div>
            );
          })}
          <div className="col-span-2 col-start-2 row-span-2 row-start-2 flex flex-col justify-center gap-1 rounded-2xl bg-bg p-2 text-center sm:p-4">
            <p className="font-display text-sm text-ink sm:text-lg">Round {g.round} of {ROUNDS}</p>
            <p className="text-xs text-muted tabular-nums sm:text-sm">
              <span className="font-semibold text-brand-strong">You {money(g.cash.you)}</span> · <span className="font-semibold text-coral">Rival {money(g.cash.rival)}</span>
            </p>
            {dice && <p className="arena-pop font-display text-3xl text-ink" aria-label={`You rolled ${dice}`}>{dice}</p>}
          </div>
        </div>
        <ul className="mt-3 space-y-0.5 text-xs text-muted" aria-live="polite">
          {g.log.map((l, k) => (
            <li key={`${g.round}-${k}-${l}`}>{l}</li>
          ))}
        </ul>
      </div>
      <div className="arena-panel space-y-4 p-5 sm:p-7">
        {stage === "roll" && (
          <button type="button" autoFocus onClick={roll} className="arena-btn w-full rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
            Roll the dice
          </button>
        )}
        {(stage === "question" || stage === "buy") && item && (
          <div key={qi} className="arena-unfold space-y-4">
            <p className="text-sm font-semibold text-muted">You landed on {here.name}. Answer to earn $100.</p>
            <Prompt item={item} />
            <Choices item={item} rnd={p.rnd} onPick={pick} reveal={result} disabled={stage !== "question"} />
          </div>
        )}
        {stage === "buy" && result && (
          <div className="space-y-3">
            <Feedback good={result.correct} text={result.correct ? `Right: +$100.` : `Not this time. The answer was ${result.right}.`} />
            <div className="flex flex-wrap gap-2">
              {canBuy && (
                <button type="button" autoFocus onClick={() => endTurn(true)} className="arena-btn flex-1 rounded-full bg-brand px-6 py-3 font-display text-lg text-white">
                  Buy {here.name} for {money(here.price ?? 0)}
                </button>
              )}
              <button type="button" autoFocus={!canBuy} onClick={() => endTurn(false)} className={`arena-btn flex-1 rounded-full px-6 py-3 font-display text-lg ${canBuy ? "border-2 border-line bg-surface text-ink" : "bg-brand text-white"}`}>
                {canBuy ? "Don't buy" : "End turn"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
