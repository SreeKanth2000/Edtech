"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { adaptTo, type Item } from "@/lib/arena/content";
import { topicTitle } from "@/lib/arena/topics";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { rival, Scoreline } from "./h2h";

type Tile = { id: string; col: number; value: number; item: Item; taken: "you" | "them" | "none" | null };

/**
 * A board of topics and values. Take turns with your rival: pick a tile, answer for its value
 * (a wrong answer costs half). Harder questions sit lower down and are worth more.
 */
export default function QuizBoard(p: GameProps) {
  const bot = useMemo(() => rival(p.rnd), [p.rnd]);
  const { tiles: start, columns } = useMemo(() => buildBoard(adaptTo(["mcq", "tf", "numeric"], p.items, p.rnd)), [p.items, p.rnd]);
  const [tiles, setTiles] = useState(start);
  const [open, setOpen] = useState<Tile | null>(null);
  const [turn, setTurn] = useState<"you" | "them">("you");
  const [note, setNote] = useState("Your pick first.");
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  // The tally for the result (read in callbacks) and the same numbers for the screen.
  const tally = useRef({ you: 0, them: 0 });
  const [score, setScore] = useState({ you: 0, them: 0 });
  const show = () => setScore({ ...tally.current });
  useEffect(() => p.round.setup({}), [p.round]);

  const settle = (next: Tile[]) => {
    if (next.every((t) => t.taken)) setTimeout(() => p.round.finish({ won: tally.current.you > tally.current.them }), 700);
  };

  // The rival's turn: it picks a tile and answers.
  useEffect(() => {
    if (turn !== "them" || open) return;
    const left = tiles.filter((t) => !t.taken);
    if (!left.length) return;
    const timer = setTimeout(() => {
      const tile = left[Math.floor(p.rnd() * left.length)];
      const got = bot.knows(tile.item);
      tally.current.them += got ? tile.value : -tile.value / 2;
      setNote(`Your rival took ${columns[tile.col]} for ${tile.value} and ${got ? "got it" : "missed"}.`);
      const next = tiles.map((t) => (t.id === tile.id ? { ...t, taken: got ? ("them" as const) : ("none" as const) } : t));
      setTiles(next);
      setTurn("you");
      show();
      settle(next);
    }, bot.thinks(1200, 2400));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, open]);

  const pick = async (a: string, el: HTMLElement) => {
    if (!open || reveal) return;
    const v = await answer(p, open.item, a, el, { loseLife: false, base: open.value });
    tally.current.you += v.correct ? open.value : -open.value / 2;
    show();
    setReveal({ right: v.right, picked: a });
    setTimeout(() => {
      const next = tiles.map((t) => (t.id === open.id ? { ...t, taken: v.correct ? ("you" as const) : ("none" as const) } : t));
      setTiles(next);
      setOpen(null);
      setReveal(null);
      setNote(v.correct ? `Yes! +${open.value}` : `Not that one (−${open.value / 2}).`);
      setTurn("them");
      settle(next);
    }, v.correct ? 450 : 900);
  };

  return (
    <div className="space-y-4">
      <Scoreline you={score.you} them={score.them} turn={open ? "you" : turn} />
      {open ? (
        <div className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
          <p className="text-sm font-semibold text-muted">
            {columns[open.col]} · {open.value}
          </p>
          <Prompt item={open.item} />
          <Choices key={open.id} item={open.item} rnd={p.rnd} onPick={pick} reveal={reveal} />
        </div>
      ) : (
        <div className="arena-panel p-3 sm:p-4">
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
            {columns.map((c) => (
              <p key={c} className="line-clamp-2 min-h-10 text-center text-xs font-bold text-ink sm:text-sm">
                {c}
              </p>
            ))}
            {tiles.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={Boolean(t.taken) || turn !== "you"}
                onClick={() => setOpen(t)}
                data-taken={t.taken ?? "no"}
                style={{ gridColumn: t.col + 1 }}
                className="arena-chip aspect-[4/3] rounded-xl bg-brand font-display text-xl text-white tabular-nums disabled:cursor-default data-[taken=you]:bg-mint data-[taken=you]:text-ink data-[taken=them]:bg-coral/70 data-[taken=none]:bg-line data-[taken=none]:text-muted sm:text-2xl"
              >
                {t.taken === "you" ? "✓" : t.taken === "them" ? "R" : t.taken === "none" ? "–" : t.value}
              </button>
            ))}
          </div>
          <p className="mt-3 text-center text-sm text-muted" aria-live="polite">
            {turn === "them" ? "Your rival is choosing…" : note}
          </p>
        </div>
      )}
    </div>
  );
}

/** Up to four columns (by topic, or sets when there are no topics), three values each. */
function buildBoard(items: Item[]) {
  const byTopic = new Map<string, Item[]>();
  for (const i of items) byTopic.set(i.topic || "set", [...(byTopic.get(i.topic || "set") ?? []), i]);
  let groups = [...byTopic.entries()].filter(([, xs]) => xs.length >= 3).slice(0, 4);
  if (groups.length < 2) {
    const all = items.slice(0, 12);
    groups = [0, 1, 2, 3].map((g) => [`Set ${g + 1}`, all.slice(g * 3, g * 3 + 3)] as [string, Item[]]).filter(([, xs]) => xs.length === 3);
  }
  const columns = groups.map(([k]) => (k.startsWith("Set ") ? k : topicTitle(k)));
  const tiles: Tile[] = [];
  groups.forEach(([, xs], col) =>
    [...xs]
      .sort((a, b) => a.difficulty - b.difficulty)
      .slice(0, 3)
      .forEach((item, row) => tiles.push({ id: `${col}-${row}`, col, value: (row + 1) * 100, item, taken: null })),
  );
  // Row by row, so the grid reads 100s, then 200s, then 300s.
  tiles.sort((a, b) => a.value - b.value || a.col - b.col);
  return { tiles, columns };
}
