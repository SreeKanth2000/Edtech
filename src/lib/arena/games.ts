import type { ContentType, Subject } from "./content";

/**
 * Every Brain Arena game: what it plays (content types it accepts, or its own generated content),
 * where it lives in the world, and how it's played. Pure, so the hub, the teacher's game picker,
 * the server and the tests all read the same list.
 */
export const GROUPS = ["quick", "h2h", "thinking", "story", "exam"] as const;
export type Group = (typeof GROUPS)[number];
export const GROUP_LABEL: Record<Group, string> = {
  quick: "Quick-fire",
  h2h: "Head-to-head",
  thinking: "Thinking and application",
  story: "Story and adventure",
  exam: "Exam skills",
};

export type Zone = "economics" | "business" | "accounting";

export type Game = {
  id: string;
  name: string;
  group: Group;
  /** One line on the cabinet. */
  blurb: string;
  /** How to play, two short sentences. */
  how: string;
  /** Content types it plays; empty when it makes its own (simulations and generated sums). */
  accepts: ContentType[];
  /** Subjects it suits (its zones); all three when it plays any content. */
  subjects: Subject[];
  /** Fewest items it needs to make a round. */
  minItems: number;
  length: "quick" | "long";
  /** Has a real-time two-player mode. */
  multiplayer?: boolean;
  /** Can be posted by a teacher as a graded mission (plays only checkable content). */
  mission?: boolean;
  /** Generates its own questions, so every round is new. */
  generated?: boolean;
  /** Narrows what it plays: exam-skills questions only, or one kind of ordering. */
  only?: "exam-skills" | "chain" | "process" | "formula";
  /** Not shown as a cabinet (the daily challenge runs through its own shrine). */
  hidden?: boolean;
  /** Accent for the cabinet art. */
  hue: "brand" | "coral" | "mint" | "accent";
};

const ALL: Subject[] = ["economics", "business", "accounting"];
const CHOICE: ContentType[] = ["mcq", "tf"];

export const GAMES: Game[] = [
  // Quick-fire
  { id: "speed-round", name: "Speed round", group: "quick", blurb: "As many right answers as you can in 60 seconds.", how: "Pick the answer before the clock runs out. Streaks build your combo multiplier.", accepts: ["mcq", "tf", "gap"], subjects: ALL, minItems: 8, length: "quick", multiplayer: true, mission: true, hue: "brand" },
  { id: "survival", name: "Survival", group: "quick", blurb: "Three lives. The questions get harder. How far can you go?", how: "Every wrong answer costs a life. Every fifth right answer levels the difficulty up.", accepts: ["mcq", "tf", "gap", "numeric"], subjects: ALL, minItems: 10, length: "long", multiplayer: true, mission: true, hue: "coral" },
  { id: "tf-blitz", name: "True or false blitz", group: "quick", blurb: "Swipe right for true, left for false. Fast.", how: "Swipe, drag or use the arrow keys. Each answer adds a second to the clock if it's right.", accepts: ["tf"], subjects: ALL, minItems: 10, length: "quick", multiplayer: true, mission: true, hue: "mint" },
  { id: "flashcard-match", name: "Flashcard match", group: "quick", blurb: "Join each term to its definition against the clock.", how: "Tap a term, then its definition. Clear the board to finish the round.", accepts: ["pair"], subjects: ALL, minItems: 5, length: "quick", multiplayer: true, mission: true, hue: "accent" },
  { id: "memory-flip", name: "Memory flip", group: "quick", blurb: "Flip cards to find each term and its definition.", how: "Turn two cards at a time. A term and its definition stay face up.", accepts: ["pair"], subjects: ALL, minItems: 6, length: "quick", mission: true, hue: "brand" },
  { id: "odd-one-out", name: "Odd one out", group: "quick", blurb: "Four ideas. One doesn't belong. Spot it.", how: "Three items share a group and one is from another. Tap the odd one.", accepts: ["sort"], subjects: ALL, minItems: 2, length: "quick", multiplayer: true, hue: "coral" },
  { id: "fill-the-gap", name: "Fill the gap", group: "quick", blurb: "Drop the missing word into the sentence.", how: "Choose the word that completes the sentence. Typed answers earn double.", accepts: ["gap"], subjects: ALL, minItems: 5, length: "quick", multiplayer: true, mission: true, hue: "mint" },
  { id: "word-scramble", name: "Word scramble", group: "quick", blurb: "Unscramble the key term from its definition.", how: "Tap the letters in the right order. A hint reveals the first letter.", accepts: ["pair"], subjects: ALL, minItems: 5, length: "quick", multiplayer: true, hue: "accent" },
  { id: "term-hangman", name: "Term hangman", group: "quick", blurb: "Guess the key term letter by letter.", how: "Read the definition and pick letters. Six misses and the paper plane falls.", accepts: ["pair"], subjects: ALL, minItems: 4, length: "quick", hue: "brand" },
  { id: "word-search", name: "Word search", group: "quick", blurb: "Find the terms hidden in the grid.", how: "Drag across the letters. Each definition is a clue to a hidden term.", accepts: ["pair"], subjects: ALL, minItems: 6, length: "quick", hue: "mint" },
  { id: "crossword", name: "Crossword", group: "quick", blurb: "A fresh crossword built from the topic's key terms.", how: "Pick a clue, type the term. Checked letters glow when they're right.", accepts: ["pair"], subjects: ALL, minItems: 6, length: "long", hue: "coral" },
  { id: "definition-bingo", name: "Definition bingo", group: "quick", blurb: "Definitions are called. Mark the terms on your card.", how: "When a definition is called, tap its term. Five in a row wins.", accepts: ["pair"], subjects: ALL, minItems: 12, length: "quick", mission: true, hue: "accent" },

  // Head-to-head
  { id: "tug-of-war", name: "Tug of war", group: "h2h", blurb: "Every right answer pulls the rope your way.", how: "Answer faster than your rival to drag the flag over your line.", accepts: CHOICE, subjects: ALL, minItems: 10, length: "quick", multiplayer: true, mission: true, hue: "coral" },
  { id: "buzzer-battle", name: "Buzzer battle", group: "h2h", blurb: "Buzz in first, then answer. Wrong buzzes cost points.", how: "Hit the buzzer when you know it. Buzz early and wrong, and your rival gets a free go.", accepts: CHOICE, subjects: ALL, minItems: 8, length: "quick", mission: true, hue: "accent" },
  { id: "quiz-board", name: "Quiz board", group: "h2h", blurb: "Pick a topic and a value. Higher values, harder questions.", how: "Take turns choosing squares. Clear the board; the highest total wins.", accepts: ["mcq", "tf", "numeric"], subjects: ALL, minItems: 12, length: "long", mission: true, hue: "brand" },
  { id: "connect-four", name: "Connect four quiz", group: "h2h", blurb: "Answer right to drop your counter. Four in a row wins.", how: "Choose a column, then answer. A right answer drops your counter there.", accepts: CHOICE, subjects: ALL, minItems: 12, length: "long", mission: true, hue: "mint" },
  { id: "spin-the-wheel", name: "Spin the wheel", group: "h2h", blurb: "Spin for points, bonuses and risks, then answer.", how: "The wheel sets the stakes: double, steal, bankrupt or a plain score.", accepts: ["mcq", "tf", "gap"], subjects: ALL, minItems: 8, length: "quick", mission: true, hue: "coral" },
  { id: "answer-auction", name: "Answer auction", group: "h2h", blurb: "Bet on how sure you are before the options appear.", how: "See the question, bid coins, then answer. Right wins your bid, wrong loses it.", accepts: ["mcq"], subjects: ALL, minItems: 8, length: "quick", hue: "accent" },

  // Thinking and application
  { id: "shift-the-curve", name: "Shift the curve", group: "thinking", blurb: "Something changes in the market. Which curve moves, and where?", how: "Pick the curve, shift it left or right, then call what happens to price and quantity.", accepts: ["diagram"], subjects: ["economics"], minItems: 4, length: "quick", hue: "brand" },
  { id: "diagram-builder", name: "Diagram builder", group: "thinking", blurb: "Build the full diagram for each event, step by step.", how: "Choose the curve, shift it, mark the new equilibrium and label the changes.", accepts: ["diagram"], subjects: ["economics"], minItems: 3, length: "long", hue: "mint" },
  { id: "elasticity-slider", name: "Elasticity slider", group: "thinking", blurb: "Set the price. Read the demand. Find the revenue sweet spot.", how: "Slide the price and watch quantity and revenue respond. Work out PED to score.", accepts: [], subjects: ["economics", "business"], minItems: 0, length: "quick", generated: true, hue: "accent" },
  { id: "market-mayor", name: "Market mayor", group: "thinking", blurb: "Run a city's economy through booms, shocks and elections.", how: "Each year, choose a policy. Keep growth up and inflation and unemployment down.", accepts: ["scenario"], subjects: ["economics"], minItems: 0, length: "long", generated: true, hue: "coral" },
  { id: "run-the-business", name: "Run the business", group: "thinking", blurb: "Twelve months. One business. Every choice shows in the numbers.", how: "Make a decision each month. Cash, reputation and profit react straight away.", accepts: ["scenario"], subjects: ["business"], minItems: 0, length: "long", generated: true, hue: "brand" },
  { id: "break-even-challenge", name: "Break-even challenge", group: "thinking", blurb: "Find the break-even point before the chart draws it.", how: "Work out the break-even output and margin of safety. The chart checks you.", accepts: ["numeric"], subjects: ["business", "accounting"], minItems: 0, length: "quick", generated: true, hue: "mint" },
  { id: "pricing-game", name: "Pricing game", group: "thinking", blurb: "Five rounds to find the profit-maximising price.", how: "Set a price, see sales and profit. Customers react; so do rivals.", accepts: [], subjects: ["business", "economics"], minItems: 0, length: "quick", generated: true, hue: "accent" },
  { id: "stock-market", name: "Stock market sim", group: "thinking", blurb: "Read the news. Buy, sell or hold before the price moves.", how: "Each headline moves share prices. Use economics to predict which way.", accepts: [], subjects: ["economics", "business"], minItems: 0, length: "long", generated: true, hue: "coral" },
  { id: "supply-chain", name: "Supply chain puzzle", group: "thinking", blurb: "Put the stages in order from raw material to customer.", how: "Tap the stages in the right order. Links light up when they connect.", accepts: ["order"], only: "process", subjects: ALL, minItems: 3, length: "quick", hue: "brand" },
  { id: "budget-balancer", name: "Budget balancer", group: "thinking", blurb: "Balance a government budget without breaking promises.", how: "Set tax and spending. Hit the deficit target and keep the voters' priorities.", accepts: [], subjects: ["economics"], minItems: 0, length: "quick", generated: true, hue: "mint" },
  { id: "balance-it", name: "Balance it", group: "thinking", blurb: "Debit or credit? Post each transaction to the right accounts.", how: "Tap the account to debit, then the one to credit. The scales tip until it balances.", accepts: ["ledger"], subjects: ["accounting", "business"], minItems: 5, length: "quick", hue: "accent" },
  { id: "ledger-detective", name: "Ledger detective", group: "thinking", blurb: "Some entries are wrong. Find them before the audit.", how: "Inspect each entry and decide: correct, or reversed. Spot the errors to close the case.", accepts: ["ledger"], subjects: ["accounting"], minItems: 6, length: "quick", hue: "coral" },
  { id: "ratio-racer", name: "Ratio racer", group: "thinking", blurb: "Calculate ratios to speed your car round the track.", how: "Each right ratio is a boost. Wrong answers stall the engine.", accepts: ["numeric"], subjects: ["accounting", "business"], minItems: 0, length: "quick", generated: true, hue: "brand" },
  { id: "depreciation-drop", name: "Depreciation drop", group: "thinking", blurb: "Catch the asset's value as it falls year by year.", how: "Work out each year's depreciation and net book value, straight line or reducing balance.", accepts: ["numeric"], subjects: ["accounting", "business"], minItems: 0, length: "quick", generated: true, hue: "mint" },
  { id: "cash-flow-river", name: "Cash flow river", group: "thinking", blurb: "Keep the boat afloat: never let the cash run dry.", how: "Time your payments and chase receipts. Steer through six months without sinking into the overdraft.", accepts: [], subjects: ["business", "accounting"], minItems: 0, length: "quick", generated: true, hue: "accent" },
  { id: "invoice-inspector", name: "Invoice inspector", group: "thinking", blurb: "One line on each invoice is wrong. Catch it.", how: "Check quantities, prices, discounts and tax. Tap the wrong line, then fix it.", accepts: [], subjects: ["accounting", "business"], minItems: 0, length: "quick", generated: true, hue: "coral" },
  { id: "sort-it-out", name: "Sort it out", group: "thinking", blurb: "Drag each card into its group before time's up.", how: "Tap a card, then its group. Sort every card, then check the set.", accepts: ["sort"], subjects: ALL, minItems: 2, length: "quick", hue: "brand" },
  { id: "chain-reaction", name: "Chain reaction", group: "thinking", blurb: "Link cause to effect in the right order and watch it ripple.", how: "Order the chain of events. A correct chain sets off the reaction.", accepts: ["order"], only: "chain", subjects: ALL, minItems: 3, length: "quick", hue: "mint" },
  { id: "percent-pop", name: "Percentage pop", group: "thinking", blurb: "Percentage changes, margins and growth rates, popping fast.", how: "Pop the bubble with the right percentage. They get trickier as you go.", accepts: [], subjects: ALL, minItems: 0, length: "quick", generated: true, hue: "accent" },
  { id: "exchange-express", name: "Exchange express", group: "thinking", blurb: "Convert currencies and call what an appreciation does.", how: "Work out the conversion, then predict the effect on exports, imports and prices.", accepts: [], subjects: ["economics", "business"], minItems: 0, length: "quick", generated: true, hue: "brand" },

  // Story and adventure
  { id: "escape-room", name: "Escape room", group: "story", blurb: "Five locked doors. Each one opens with a different kind of puzzle.", how: "Solve the lock on each door to escape. A wrong answer costs 15 seconds; a hint costs 20.", accepts: ["mcq", "tf", "gap", "numeric", "order"], subjects: ALL, minItems: 5, length: "long", hue: "coral" },
  { id: "case-detective", name: "Case detective", group: "story", blurb: "Read the case, weigh the evidence, make the call.", how: "Each case unfolds in steps. Choose the best decision and see why.", accepts: ["scenario"], subjects: ALL, minItems: 1, length: "long", hue: "brand" },
  { id: "market-tycoon", name: "Market Tycoon", group: "story", blurb: "Roll, answer and build a business empire around the board.", how: "Roll, answer to earn cash, buy firms and collect rent. Richest after 12 rounds wins.", accepts: CHOICE, subjects: ALL, minItems: 15, length: "long", mission: true, hue: "accent" },
  { id: "endless-runner", name: "Endless runner", group: "story", blurb: "Run through the right gate. Wrong gate, you trip.", how: "Switch lanes into the gate with the right answer. The pace keeps rising.", accepts: CHOICE, subjects: ALL, minItems: 10, length: "quick", mission: true, hue: "mint" },

  // Exam skills
  { id: "command-word-dash", name: "Command word dash", group: "exam", blurb: "Explain, analyse, evaluate: know what each one asks.", how: "Match each task to its command word, fast. Every exam paper starts here.", accepts: ["mcq", "pair"], only: "exam-skills", subjects: ALL, minItems: 6, length: "quick", hue: "brand" },
  { id: "mark-it", name: "Mark it", group: "exam", blurb: "You're the examiner. How many marks does this answer get?", how: "Read the mark scheme and the student answer, then award the marks. One mark out still scores a little.", accepts: [], subjects: ALL, minItems: 0, length: "quick", generated: true, hue: "coral" },
  { id: "spot-the-mistake", name: "Spot the mistake", group: "exam", blurb: "Four statements. One is wrong. Which?", how: "Three statements are true and one is false. Find the false one.", accepts: ["tf"], subjects: ALL, minItems: 8, length: "quick", mission: true, hue: "mint" },
  { id: "formula-forge", name: "Formula forge", group: "exam", blurb: "Forge each formula from its parts.", how: "Tap the parts in order to build each formula. A wrong order shows the right one.", accepts: ["order"], only: "formula", subjects: ALL, minItems: 3, length: "quick", hue: "accent" },

  // Motivation
  { id: "daily-challenge", name: "Daily challenge", group: "quick", blurb: "Ten mixed questions, the same for everyone today.", how: "Answer all ten. Every right answer scores; streaks multiply. One go a day counts for the bonus.", accepts: ["mcq", "tf", "gap", "numeric"], subjects: ALL, minItems: 5, length: "quick", hidden: true, hue: "accent" },
  { id: "boss-battle", name: "Boss battle", group: "story", blurb: "The end-of-unit boss. Mixed questions, no mercy.", how: "Right answers hit the boss; wrong ones hit you. Beat it to earn the unit crown.", accepts: ["mcq", "tf", "gap", "numeric"], subjects: ALL, minItems: 12, length: "long", mission: true, hue: "coral" },
];

export const gameById = new Map(GAMES.map((g) => [g.id, g]));

/** Games that can play this set of content types (at least one accepted type present). */
export function gamesFor(types: Iterable<string>, opts: { missionOnly?: boolean; subject?: Subject } = {}) {
  const have = new Set(types);
  return GAMES.filter(
    (g) =>
      !g.hidden &&
      g.accepts.some((t) => have.has(t)) &&
      (!opts.missionOnly || g.mission) &&
      (!opts.subject || g.subjects.includes(opts.subject)),
  );
}

/** Whether an item suits a game's narrower slice (see Game.only). */
export function suits(g: Pick<Game, "only">, i: { topic: string; type: string; kind?: string }) {
  if (!g.only) return true;
  if (g.only === "exam-skills") return i.topic.endsWith("-exam-skills");
  return i.type === "order" && (i.kind ?? "process") === g.only;
}
