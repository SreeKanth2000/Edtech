"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { adaptTo } from "@/lib/arena/content";
import { sfx } from "../engine/sound";
import { Choices, Prompt } from "../engine/question";
import { answer, type GameProps } from "../engine/types";
import { rival, Scoreline } from "./h2h";
import { useDeck } from "./use-deck";

const ROUNDS = 10;

/**
 * Read the question, then buzz (space bar or the big button) before your rival does. Only the one
 * who buzzed answers: right scores 2, wrong costs 1 and hands the rival a free go.
 */
export default function BuzzerBattle(p: GameProps) {
  const deck = useDeck(p, () => adaptTo(["mcq", "tf"], p.items, p.rnd));
  const bot = useMemo(() => rival(p.rnd), [p.rnd]);
  const [phase, setPhase] = useState<"read" | "you" | "them" | "after">("read");
  const [them, setThem] = useState(0);
  const [you, setYou] = useState(0);
  const [note, setNote] = useState("");
  const [reveal, setReveal] = useState<{ right: string; picked: string } | null>(null);
  const done = useRef(0);
  const [asked, setAsked] = useState(1);
  const tally = useRef({ you: 0, them: 0 });
  const addYou = (n: number) => {
    tally.current.you += n;
    setYou(tally.current.you);
  };
  const addThem = (n: number) => {
    tally.current.them += n;
    setThem(tally.current.them);
  };
  useEffect(() => p.round.setup({}), [p.round]);

  const next = () =>
    setTimeout(() => {
      done.current++;
      if (done.current >= ROUNDS) {
        p.round.finish({ won: tally.current.you > tally.current.them });
        return;
      }
      setReveal(null);
      setNote("");
      setAsked(done.current + 1);
      setPhase("read");
      deck.next();
    }, 900);

  const item = deck.current;
  // The rival buzzes after a while unless you do first.
  useEffect(() => {
    if (phase !== "read") return;
    const timer = setTimeout(() => {
      setPhase("them");
      sfx("tick");
      setTimeout(() => {
        if (bot.knows(item)) {
          addThem(2);
          setNote("Your rival buzzed and got it.");
        } else setNote("Your rival buzzed… and got it wrong.");
        setPhase("after");
        next();
      }, 900);
    }, bot.thinks(2600, 6500));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, deck.key]);

  const buzz = () => {
    if (phase !== "read") return;
    sfx("buzz");
    setPhase("you");
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && phase === "read") {
        e.preventDefault();
        buzz();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!item) return null;
  const pick = async (a: string, el: HTMLElement) => {
    const v = await answer(p, item, a, el, { loseLife: false, base: 150 });
    setReveal({ right: v.right, picked: a });
    if (v.correct) addYou(2);
    else {
      addYou(-1);
      const stole = bot.knows(item);
      if (stole) addThem(1);
      setNote(stole ? "Wrong, and your rival stole the point." : "Wrong, and your rival missed it too.");
    }
    setPhase("after");
    next();
  };

  return (
    <div className="space-y-4">
      <Scoreline you={you} them={them} turn={phase === "you" ? "you" : phase === "them" ? "them" : null} />
      <div key={deck.key} className="arena-panel arena-unfold space-y-5 p-5 sm:p-7">
        <p className="text-sm font-semibold text-muted">
          Question {Math.min(asked, ROUNDS)} of {ROUNDS}
        </p>
        <Prompt item={item} />
        {phase === "read" && (
          <button type="button" onClick={buzz} className="arena-btn arena-buzzer mx-auto grid size-32 place-items-center rounded-full bg-coral font-display text-2xl text-white shadow-[0_8px_0_#c94a3f]">
            Buzz!
            <span className="sr-only"> (or press space)</span>
          </button>
        )}
        {phase === "you" && <Choices key={deck.key} item={item} rnd={p.rnd} onPick={pick} reveal={reveal} />}
        {(phase === "them" || phase === "after") && <p className="text-center font-semibold text-ink">{note || "Your rival buzzed first…"}</p>}
        {phase === "after" && reveal && <Choices key={`${deck.key}-r`} item={item} rnd={p.rnd} onPick={() => {}} reveal={reveal} disabled />}
      </div>
    </div>
  );
}
