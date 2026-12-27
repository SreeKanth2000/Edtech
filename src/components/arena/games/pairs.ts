import { shuffle, type Item, type ItemOf } from "@/lib/arena/content";

export type Pair = ItemOf<"pair">;

/** Up to n term–definition pairs with different terms, optionally only terms that fit a test. */
export function pairsOf(items: Item[], n: number, rnd: () => number, fits: (term: string) => boolean = () => true): Pair[] {
  const seen = new Set<string>();
  const out: Pair[] = [];
  for (const i of shuffle(items, rnd)) {
    if (i.type !== "pair") continue;
    const k = i.term.toLowerCase();
    if (seen.has(k) || !fits(i.term)) continue;
    seen.add(k);
    out.push(i);
    if (out.length >= n) break;
  }
  return out;
}

/** Letters only, upper case: what word games play with. */
export const letters = (term: string) => term.toUpperCase().replace(/[^A-Z]/g, "");
/** A term that works as one word in a grid: 3–10 letters once spaces and hyphens go. */
export const gridWord = (term: string) => {
  const l = letters(term);
  return l.length >= 3 && l.length <= 10 && /^[a-z\s-]+$/i.test(term);
};
