import type { ContentType } from "./content";
import { GAMES } from "./games";
import { PLAYABLE } from "./playable";

/**
 * Which Brain Arena games a teacher can post a quiz as (a "mission"), worked out from its questions
 * with plain rules: no AI. Shared by the teacher's publish panel (browser) and the server check.
 */

/** A flashcard posted as a game becomes this multiple-choice question; pair games read it back. */
export const PAIR_PROMPT = /^Which term matches: “([\s\S]+)”$/;
export const pairPrompt = (definition: string) => `Which term matches: “${definition.trim()}”`;

export type MissionQuestion = { type: string; prompt: string; options: unknown };
export type GameOption = { id: string; name: string; blurb: string; hue: string; group: string; why: string };

const WHY: Partial<Record<ContentType, string>> = {
  mcq: "multiple-choice questions",
  tf: "true or false questions",
  pair: "terms and definitions",
};

/** The content types a quiz's questions can be played as. Written (short answer) questions can't. */
export function missionContentTypes(questions: MissionQuestion[]): { types: ContentType[]; playable: number } {
  const types = new Set<ContentType>();
  let playable = 0;
  let pairs = 0;
  for (const q of questions) {
    if (q.type === "true_false") {
      types.add("tf");
      playable++;
    } else if (q.type === "mcq" && Array.isArray(q.options) && q.options.length >= 2) {
      types.add("mcq");
      playable++;
      if (PAIR_PROMPT.test(q.prompt.trim())) pairs++;
    }
  }
  // Every question is a flashcard turned into a question: the pair games fit too.
  if (pairs > 0 && pairs === playable) types.add("pair");
  return { types: [...types], playable };
}

/** Games that fit: built, open to missions, accepting this content, and with enough questions to play. */
export function missionGameOptions(questions: MissionQuestion[]): GameOption[] {
  const { types, playable } = missionContentTypes(questions);
  if (!playable || playable < questions.length) return [];
  return GAMES.filter((g) => g.mission && !g.hidden && PLAYABLE.has(g.id))
    .filter((g) => playable >= Math.min(g.minItems, 5))
    .map((g) => ({ g, fit: g.accepts.filter((a) => types.includes(a)) }))
    // A game that only takes true/false fits only when every question is true/false.
    .filter(({ g, fit }) => fit.length > 0 && (g.accepts.length > 1 || types.length === 1 || (fit[0] === "pair" && types.includes("pair"))))
    .map(({ g, fit }) => ({ id: g.id, name: g.name, blurb: g.blurb, hue: g.hue, group: g.group, why: `Fits ${fit.map((f) => WHY[f] ?? f).join(" and ")}` }));
}

/** Only short-answer questions can't become a game; say why rather than show an empty list. */
export function missionBlocker(questions: MissionQuestion[]): string | null {
  const { playable } = missionContentTypes(questions);
  if (!questions.length) return "Add questions first.";
  if (playable < questions.length) return "Written (short answer) questions can't be played as a game. Post it as a quiz, or remove them.";
  return missionGameOptions(questions).length ? null : "No game fits these questions yet.";
}

/**
 * Flashcards posted as a game: each card becomes "Which term matches: definition", with the card's
 * term and three other terms from the set as options. Needs at least four cards.
 */
export function flashcardQuestions(cards: { front: string; back: string }[], rnd: () => number = Math.random) {
  const clean = cards.map((c) => ({ term: c.front.trim(), definition: c.back.trim() })).filter((c) => c.term && c.definition);
  const terms = [...new Set(clean.map((c) => c.term))];
  if (terms.length < 4) return [];
  const pick = <T,>(xs: T[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return clean.map((c) => {
    const options = pick([c.term, ...pick(terms.filter((x) => x !== c.term)).slice(0, 3)]);
    return { prompt: pairPrompt(c.definition), options, correct: options.indexOf(c.term) };
  });
}
