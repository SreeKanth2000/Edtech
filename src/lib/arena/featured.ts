import type { Subject } from "./content";
import { GAMES, type Game } from "./games";
import { PLAYABLE } from "./playable";

export type Featured = { gameId: string; reason: "weak" | "yours" | "popular" | "subject"; topic: string | null; topicTitle: string | null };

/**
 * The three games shown for a subject on the Brain Arena hub: one aimed at the student's weakest
 * topic in that subject (a game that plays its questions), then the games they play most, then the
 * single game everyone plays most, then games made for this subject alone (so each subject's row
 * looks like that subject), then the arena's own order. Never the same game twice, and never a boss
 * level (those belong to a unit).
 */
export function featuredGames(
  subject: Subject,
  input: {
    /** This student's plays per game. */
    mine: Record<string, number>;
    /** Everyone's plays per game. */
    everyone: Record<string, number>;
    /** The student's weakest topic in this subject, if they have one yet. */
    weak?: { topic: string; title: string } | null;
  },
  count = 3,
): Featured[] {
  const games = GAMES.filter((g) => !g.hidden && g.id !== "boss-battle" && PLAYABLE.has(g.id) && g.subjects.includes(subject));
  const out: Featured[] = [];
  const taken = new Set<string>();
  const add = (g: Game | undefined, reason: Featured["reason"], weak = false) => {
    if (!g || taken.has(g.id) || out.length >= count) return;
    taken.add(g.id);
    out.push({ gameId: g.id, reason, topic: weak ? (input.weak?.topic ?? null) : null, topicTitle: weak ? (input.weak?.title ?? null) : null });
  };
  // Practise the weak topic with a question game (its own past favourite of those, if any).
  if (input.weak) {
    const questionGames = games.filter((g) => g.accepts.length > 0 && !g.generated);
    const best = [...questionGames].sort((a, b) => (input.mine[b.id] ?? 0) - (input.mine[a.id] ?? 0))[0];
    add(best, "weak", true);
  }
  for (const g of [...games].filter((g) => (input.mine[g.id] ?? 0) > 0).sort((a, b) => (input.mine[b.id] ?? 0) - (input.mine[a.id] ?? 0))) add(g, "yours");
  const popular = [...games].filter((g) => (input.everyone[g.id] ?? 0) > 0).sort((a, b) => (input.everyone[b.id] ?? 0) - (input.everyone[a.id] ?? 0));
  add(popular[0], "popular");
  for (const g of games.filter((g) => g.subjects.length < 3)) add(g, "subject");
  for (const g of games) add(g, "subject");
  return out;
}
