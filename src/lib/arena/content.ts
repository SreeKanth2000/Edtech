/**
 * Brain Arena's one content format. Every game plays items of these types, so any content
 * (the seeded bank, the question bank, approved flashcards, a teacher's quiz) can be played in
 * any game that accepts its type. Pure: shared by the server, the games and the tests.
 */

export const SUBJECTS = ["economics", "business", "accounting"] as const;
export type Subject = (typeof SUBJECTS)[number];
export const SUBJECT_LABEL: Record<Subject, string> = { economics: "Economics", business: "Business", accounting: "Accounting" };

/** IGCSE and O Level share one shelf: their syllabuses cover the same ground. */
export const LEVELS = ["igcse", "alevel", "ib"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { igcse: "IGCSE / O Level", alevel: "AS & A Level", ib: "IB Diploma" };

export const CONTENT_TYPES = ["mcq", "tf", "pair", "gap", "order", "sort", "numeric", "diagram", "scenario", "ledger"] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
export const CONTENT_TYPE_LABEL: Record<ContentType, string> = {
  mcq: "Multiple choice",
  tf: "True or false",
  pair: "Term and definition",
  gap: "Fill the gap",
  order: "Put in order",
  sort: "Sort into groups",
  numeric: "Calculation",
  diagram: "Diagram (curve shifts)",
  scenario: "Case with decisions",
  ledger: "Ledger entries",
};

export type Difficulty = 1 | 2 | 3;
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { 1: "Warm-up", 2: "Core", 3: "Stretch" };

export type Curve = "demand" | "supply" | "AD" | "SRAS" | "LRAS";
export type Shift = "left" | "right";
export type Move = "up" | "down" | "same";

export type Body =
  | { type: "mcq"; q: string; options: string[]; answer: number }
  | { type: "tf"; statement: string; answer: boolean }
  | { type: "pair"; term: string; definition: string }
  | { type: "gap"; text: string; answer: string; options: string[] }
  | { type: "order"; prompt: string; steps: string[]; kind?: "chain" | "process" | "formula" }
  | { type: "sort"; prompt: string; buckets: string[]; items: { text: string; bucket: number }[] }
  | { type: "numeric"; q: string; answer: number; unit?: string; tolerance?: number; working?: string }
  | { type: "diagram"; market: string; event: string; curve: Curve; shift: Shift; price: Move; quantity: Move }
  | { type: "scenario"; title: string; setup: string; steps: { prompt: string; choices: { text: string; best: boolean; feedback: string }[] }[] }
  | { type: "ledger"; transaction: string; debit: string; credit: string; amount: number; accounts: string[] };

export type Item = Body & {
  id: string;
  subject: Subject;
  levels: Level[];
  topic: string;
  difficulty: Difficulty;
  /** One or two plain sentences shown on the results screen. */
  explain?: string;
};

export type ItemOf<T extends ContentType> = Extract<Item, { type: T }>;

export const isSubject = (x: unknown): x is Subject => (SUBJECTS as readonly unknown[]).includes(x);
export const isLevel = (x: unknown): x is Level => (LEVELS as readonly unknown[]).includes(x);
export const isContentType = (x: unknown): x is ContentType => (CONTENT_TYPES as readonly unknown[]).includes(x);

/** Checks an item is complete and consistent; returns the problem in plain words, or null. */
export function itemProblem(i: Item): string | null {
  const blank = (s: unknown) => typeof s !== "string" || !s.trim();
  switch (i.type) {
    case "mcq":
      if (blank(i.q)) return "question is empty";
      if (i.options.length < 2 || i.options.some(blank)) return "needs at least two filled options";
      if (new Set(i.options.map((o) => o.toLowerCase())).size !== i.options.length) return "options repeat";
      if (!(i.answer >= 0 && i.answer < i.options.length)) return "answer is not one of the options";
      return null;
    case "tf":
      return blank(i.statement) ? "statement is empty" : null;
    case "pair":
      return blank(i.term) || blank(i.definition) ? "term or definition is empty" : null;
    case "gap":
      if (!i.text.includes("___")) return "text has no ___ gap";
      if (!i.options.includes(i.answer)) return "answer is not among the options";
      return new Set(i.options).size === i.options.length ? null : "options repeat";
    case "order":
      return i.steps.length >= 3 && new Set(i.steps).size === i.steps.length ? null : "needs three or more different steps";
    case "sort":
      if (i.buckets.length < 2) return "needs two or more groups";
      return i.items.length >= 4 && i.items.every((x) => x.bucket >= 0 && x.bucket < i.buckets.length) ? null : "needs four or more items in valid groups";
    case "numeric":
      return Number.isFinite(i.answer) && !blank(i.q) ? null : "needs a question and a number answer";
    case "diagram":
      return blank(i.event) ? "event is empty" : null;
    case "scenario":
      if (!i.steps.length) return "needs at least one decision";
      return i.steps.every((s) => s.choices.length >= 2 && s.choices.some((c) => c.best)) ? null : "each decision needs two or more choices and a best one";
    case "ledger":
      if (!i.accounts.includes(i.debit) || !i.accounts.includes(i.credit)) return "debit and credit must be among the accounts";
      return i.debit !== i.credit && i.amount > 0 ? null : "debit and credit must differ and the amount be positive";
  }
}

/** A number answer is right within its tolerance (default: exact to 2 decimal places). */
export function numericCorrect(answer: number, given: number, tolerance?: number) {
  if (!Number.isFinite(given)) return false;
  const tol = tolerance ?? 0.005;
  return Math.abs(given - answer) <= tol + 1e-9;
}

/** The right answer of an item, as one plain line (results screen and explanations). */
export function answerText(i: Item): string {
  switch (i.type) {
    case "mcq":
      return i.options[i.answer];
    case "tf":
      return i.answer ? "True" : "False";
    case "pair":
      return `${i.term}: ${i.definition}`;
    case "gap":
      return i.text.replace("___", i.answer);
    case "order":
      return i.steps.join(" → ");
    case "sort":
      return i.buckets.map((b, n) => `${b}: ${i.items.filter((x) => x.bucket === n).map((x) => x.text).join(", ")}`).join(" · ");
    case "numeric":
      return `${fmt(i.answer)}${i.unit ? ` ${i.unit}` : ""}`;
    case "diagram":
      return `${CURVE_LABEL[i.curve]} shifts ${i.shift}: price ${i.price}, quantity ${i.quantity}`;
    case "scenario":
      return i.steps.map((s) => s.choices.find((c) => c.best)!.text).join(" → ");
    case "ledger":
      return `Debit ${i.debit}, credit ${i.credit} ${fmt(i.amount)}`;
  }
}

/** The question side of an item, as one plain line. */
export function promptText(i: Item): string {
  switch (i.type) {
    case "mcq":
      return i.q;
    case "tf":
      return i.statement;
    case "pair":
      return i.definition;
    case "gap":
      return i.text;
    case "order":
    case "sort":
      return i.prompt;
    case "numeric":
      return i.q;
    case "diagram":
      return `${i.market}: ${i.event}`;
    case "scenario":
      return i.title;
    case "ledger":
      return i.transaction;
  }
}

export const CURVE_LABEL: Record<Curve, string> = { demand: "Demand", supply: "Supply", AD: "Aggregate demand", SRAS: "Short-run aggregate supply", LRAS: "Long-run aggregate supply" };

export const fmt = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-GB") : n.toLocaleString("en-GB", { maximumFractionDigits: 2 }));

/** A small stable hash, for item ids made from their text (re-seeding keeps the same ids). */
export function hashId(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Turns other content into play items so the same set works in more games:
 * - a true/false statement becomes a two-option choice (playable in choice games),
 * - a pair becomes "which term matches this definition?" using other pairs as wrong options,
 * - a gap becomes a choice of the missing word.
 * Returns only items whose type the game accepts.
 */
export function adaptTo(accepts: readonly ContentType[], items: Item[], rnd: () => number = Math.random): Item[] {
  const want = new Set(accepts);
  const pairs = items.filter((i): i is ItemOf<"pair"> => i.type === "pair");
  const out: Item[] = [];
  for (const i of items) {
    if (want.has(i.type)) {
      out.push(i);
      continue;
    }
    if (!want.has("mcq")) continue;
    if (i.type === "tf") out.push({ ...base(i), type: "mcq", q: `True or false: ${i.statement}`, options: ["True", "False"], answer: i.answer ? 0 : 1 });
    else if (i.type === "gap") out.push({ ...base(i), type: "mcq", q: i.text, options: i.options, answer: i.options.indexOf(i.answer) });
    else if (i.type === "pair" && pairs.length >= 4) {
      const wrong = shuffle(pairs.filter((p) => p.term !== i.term), rnd).slice(0, 3).map((p) => p.term);
      const options = shuffle([i.term, ...wrong], rnd);
      out.push({ ...base(i), type: "mcq", q: `Which term matches: “${i.definition}”`, options, answer: options.indexOf(i.term) });
    }
  }
  return out;
}

function base(i: Item) {
  return { id: i.id, subject: i.subject, levels: i.levels, topic: i.topic, difficulty: i.difficulty, explain: i.explain ?? answerText(i) };
}

export function shuffle<T>(xs: readonly T[], rnd: () => number = Math.random): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A seeded random generator (same seed, same sequence): daily challenges and tests. */
export function seeded(seed: number | string) {
  let s = (typeof seed === "string" ? parseInt(hashId(seed), 36) : seed) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}
