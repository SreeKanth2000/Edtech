"use client";

import { useEffect, useMemo, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { rival } from "./h2h";
import { useDeck } from "./use-deck";

const COLS = 7;
const ROWS = 6;
type Cell = 0 | 1 | 2; // empty, you, rival
type Board = Cell[][]; // [col][row from the bottom]

const empty = (): Board => Array.from({ length: COLS }, () => []);
const height = (b: Board, c: number) => b[c].length;

function wins(b: Board, who: Cell) {
  const at = (c: number, r: number) => (c >= 0 && c < COLS && r >= 0 && r < ROWS ? (b[c][r] ?? 0) : 0);
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < ROWS; r++)
      for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]])
        if ([0, 1, 2, 3].every((k) => at(c + dc * k, r + dr * k) === who)) return true;
  return false;
}

const drop = (b: Board, c: number, who: Cell): Board => b.map((col, i) => (i === c ? [...col, who] : col));

/** The rival's column: win if it can, block you if it must, else near the middle. */
function rivalColumn(b: Board, rnd: () => number) {
  const open = [...Array(COLS).keys()].filter((c) => height(b, c) < ROWS);
  return (
    open.find((c) => wins(drop(b, c, 2), 2)) ??
    open.find((c) => wins(drop(b, c, 1), 1)) ??
    open.sort((a, z) => Math.abs(a - 3) - Math.abs(z - 3) + (rnd() - 0.5) * 2.5)[0]
  );
}

/**
 * Connect four, but every counter must be earned: choose a column, then answer. Right drops your
 * counter there; wrong loses the turn. Your rival plays the same way.
 */
export default function ConnectFour(p: GameProps) {
  const deck = useDeck(p, () => adaptTo(["mcq", "tf"], p.items, p.rnd));
  const bot = useMemo(() => rival(p.rnd, 0.62), [p.rnd]);
  const [board, setBoard] = useState<Board>(empty);
  const [col, setCol] = useState<number | null>(null);
  const [turn, setTurn] = useState<"you" | "them">("you");
  const [note, setNote] = useState("Choose a column.");
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const [over, setOver] = useState(false);
  useEffect(() => p.round.setup({}), [p.round]);

  const end = (b: Board) => {
    if (wins(b, 1)) return finish(true);
    if (wins(b, 2)) return finish(false);
    if (b.every((c) => c.length >= ROWS)) return finish(false);
    return false;
  };
  const finish = (won: boolean) => {
    setOver(true);
    setTimeout(() => p.round.finish({ won }), 900);
    return true;
  };

  useEffect(() => {
    if (turn !== "them" || over) return;
    const timer = setTimeout(() => {
      const c = rivalColumn(board, p.rnd);
      const got = bot.knows(deck.current);
      const next = got ? drop(board, c, 2) : board;
      setBoard(next);
      setNote(got ? `Your rival answered right and dropped in column ${c + 1}.` : "Your rival got its question wrong. Your turn.");
      deck.next();
      if (!end(next)) setTurn("you");
    }, bot.thinks(1300, 2600));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);

  const item = deck.current;
  if (!item) return null;
  const pick = async (a: string, el: HTMLElement) => {
    if (col === null || reveal) return;
    const v = await answer(p, item, a, el, { loseLife: false, base: 120 });
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      const next = v.correct ? drop(board, col, 1) : board;
      setBoard(next);
      setReveal(null);
      setCol(null);
      setNote(v.correct ? "Counter dropped!" : "Wrong: no counter this turn.");
      deck.next();
      if (!end(next)) setTurn("them");
    }, v.correct ? 350 : 800);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_1fr] lg:items-start">
      <div className="arena-panel p-3">
        <div className="grid grid-cols-7 gap-1.5 rounded-2xl bg-brand p-2" role="grid" aria-label="Connect four board">
          {[...Array(COLS).keys()].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Column ${c + 1}${height(board, c) >= ROWS ? " (full)" : ""}`}
              disabled={turn !== "you" || col !== null || height(board, c) >= ROWS || over}
              onClick={() => setCol(c)}
              className="arena-c4-col flex flex-col-reverse gap-1.5 rounded-xl p-0.5 enabled:hover:bg-white/15"
            >
              {[...Array(ROWS).keys()].map((r) => {
                const v = board[c][r] ?? 0;
                return (
                  <span key={r} className="grid aspect-square place-items-center rounded-full bg-white/90">
                    {v !== 0 && <span className={`arena-c4-drop size-[86%] rounded-full ${v === 1 ? "bg-accent" : "bg-coral"}`} style={{ "--rows": ROWS - r } as React.CSSProperties} />}
                  </span>
                );
              })}
            </button>
          ))}
        </div>
        <p className="mt-2 flex justify-center gap-4 text-xs font-semibold text-muted">
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-accent" />You</span>
          <span className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-coral" />Rival bot</span>
        </p>
      </div>
      <div className="arena-panel space-y-4 p-5 sm:p-6" aria-live="polite">
        {col !== null ? (
          <div key={deck.key} className="arena-unfold space-y-5">
            <p className="text-sm font-semibold text-muted">Answer to drop in column {col + 1}</p>
            <Prompt item={item} />
            <Choices key={deck.key} item={item} rnd={p.rnd} onPick={pick} reveal={reveal} />
          </div>
        ) : (
          <p className="font-display text-xl text-ink">{turn === "them" ? "Your rival is thinking…" : note}</p>
        )}
      </div>
    </div>
  );
}
