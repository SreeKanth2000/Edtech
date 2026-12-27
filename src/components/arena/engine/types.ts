import type { Item } from "@/lib/arena/content";
import type { Game } from "@/lib/arena/games";
import type { Round } from "./store";

export type Verdict = { correct: boolean; right: string };

/** What every game receives from the host. */
export type GameProps = {
  game: Game;
  items: Item[];
  round: Round;
  /** Seeded random for this round, so a shared round plays the same on both screens. */
  rnd: () => number;
  /** Checks an answer: locally in free play, on the server in a teacher's mission. */
  check: (item: Item, answer: string) => Promise<Verdict>;
  subject: string;
  level: string;
  /** A live game with a friend: who they are, and a feed of their right answers (instead of a bot). */
  versus?: Versus;
};

export type Versus = { name: string; onRight: (cb: () => void) => () => void };

/** Checks the answer and scores it in one step: chime and burst when right, shake and a lost life when wrong. */
export async function answer(p: GameProps, item: Item, given: string, el?: Element | null, o: { base?: number; loseLife?: boolean } = {}) {
  const v = await p.check(item, given);
  if (v.correct) p.round.right(item, el, o.base ?? 100);
  else p.round.wrong(item, el, v.right, o.loseLife ?? true);
  return v;
}
