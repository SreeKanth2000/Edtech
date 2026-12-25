/*
 * The Paper maker's request box. Not an AI: it understands a fixed set of
 * sentence patterns, and says so (with examples) when a request doesn't fit.
 *
 *   "A 20 question quiz on inflation for IGCSE Economics"
 *   "3 questions on motivation, 6 marks each, from IGCSE Business"
 *   "A 40 mark test on market failure in IB Economics"
 *   "3 questions on break-even from AS Level Business Paper 2"
 *   "Swap question 2" · "Remove question 3" · "Start over"
 */

export type QuestionKind = "mcq" | "written" | "any";

export type BuildRequest = {
  action: "build";
  /** What it will be saved as. */
  saveAs: "quiz" | "test" | "assessment" | null;
  count: number | null;
  totalMarks: number | null;
  marksEach: number | null;
  topic: string | null;
  programmeId: string | null;
  boardId: string | null;
  subjectId: string | null;
  level: string | null;
  paper: string | null;
  kind: QuestionKind;
  /** "add" keeps the current questions and adds these. */
  add: boolean;
};

export type Intent =
  | BuildRequest
  | { action: "swap" | "remove"; number: number }
  | { action: "move"; number: number; to: number }
  | { action: "reset" }
  | { action: "help"; reason: string };

export const NOT_AI_NOTE =
  "This box isn't an AI. It understands a few kinds of request about the question bank, like the examples below.";

export const EXAMPLES = [
  "A 20 question quiz on inflation for IGCSE Economics",
  "3 questions on motivation, 6 marks each, from IGCSE Business",
  "A 40 mark test on market failure in IB Economics",
  "3 questions on break-even from AS Level Business Paper 2",
  "Add 5 MCQs on elasticity",
  "Swap question 2",
  "Remove question 3",
  "Move question 4 to 1",
  "Start over",
];

const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
};
const NUM = String.raw`(\d+|${Object.keys(WORD_NUMBERS).filter((w) => w.length > 2).join("|")})`;
const toNumber = (s: string) => (/^\d+$/.test(s) ? Number(s) : WORD_NUMBERS[s.toLowerCase()] ?? NaN);

/** Programme names, longest first so "AS Level" wins over "A Level". */
const PROGRAMMES: [RegExp, string, string | null][] = [
  [/\b(as\s*(?:&|and)\s*a\s*level|a\s*-?\s*levels?)\b/i, "a-level", "full"],
  [/\bas\s*-?\s*level\b|\bias\b/i, "a-level", "as"],
  [/\bi\s*gcse\b/i, "igcse", null],
  [/\bo\s*-?\s*levels?\b/i, "o-level", null],
  [/\bib(\s*diploma)?\b/i, "ib", null],
  [/\bap\b|\badvanced placement\b/i, "ap", null],
];

const SUBJECTS: [RegExp, string][] = [
  [/\bbusiness\s*management\b|\bbm\b/i, "business-management"],
  [/\bbusiness(\s*studies)?\b/i, "business"],
  [/\baccount(ing|s)\b/i, "accounting"],
  [/\bmicro\s*-?\s*economics\b|\bmicro\b/i, "microeconomics"],
  [/\bmacro\s*-?\s*economics\b|\bmacro\b/i, "macroeconomics"],
  [/\beconomics\b|\becon\b/i, "economics"],
];

const BOARDS: [RegExp, string][] = [
  [/\b(cambridge|cie|caie)\b/i, "cie"],
  [/\b(edexcel|pearson)\b/i, "edexcel"],
];

export function parseRequest(input: string): Intent {
  const text = input.trim().replace(/\s+/g, " ");
  const lower = text.toLowerCase();
  if (!text) return { action: "help", reason: "Type a request, or pick one of the examples." };
  if (/^(help|examples?|\?)$/.test(lower)) return { action: "help", reason: "Here's what the box understands." };
  if (/^(start (over|again)|clear( all)?|reset|new paper)\b/.test(lower)) return { action: "reset" };

  let m = lower.match(new RegExp(String.raw`^(swap|replace|change|remove|delete|drop)\s+(?:question\s+|q\s*)?#?${NUM}\b`));
  if (m) {
    const n = toNumber(m[2]);
    if (!n) return { action: "help", reason: "Which question? For example: Swap question 2." };
    return { action: /swap|replace|change/.test(m[1]) ? "swap" : "remove", number: n };
  }
  m = lower.match(new RegExp(String.raw`^move\s+(?:question\s+|q\s*)?${NUM}\s+(?:to|before)\s+(?:position\s+|question\s+)?${NUM}\b`));
  if (m) return { action: "move", number: toNumber(m[1]), to: toNumber(m[2]) };

  const add = /^(add|plus|and)\b/.test(lower);
  const saveAs = /\bassessment\b/.test(lower) ? "assessment" : /\b(test|paper|exam|mock)\b/.test(lower) ? "test" : /\bquiz\b/.test(lower) ? "quiz" : null;

  const totalM =
    lower.match(new RegExp(String.raw`\b${NUM}\s*-?\s*marks?\s+(?:test|quiz|paper|assessment|exam|mock)\b`)) ??
    lower.match(new RegExp(String.raw`\b(?:total(?:ling|ing)?|worth|out of|for)\s+${NUM}\s*marks?\b(?!\s*each)`));
  const eachM = lower.match(new RegExp(String.raw`\b${NUM}\s*-?\s*marks?\s*(?:each|per question|apiece)\b|\beach\s*(?:worth\s*)?${NUM}\s*marks?\b`));
  const countM = lower.match(new RegExp(String.raw`\b${NUM}\s*-?\s*(?:questions?|qs|mcqs?|multiple[\s-]*choice(?: questions?)?|items?|data[\s-]*response(?: questions?)?|essays?|short(?:[\s-]*answer)?(?: questions?)?|long(?: answer)?(?: questions?)?)\b`));

  const programme = PROGRAMMES.find(([re]) => re.test(text));
  const subject = SUBJECTS.find(([re]) => re.test(text));
  const board = BOARDS.find(([re]) => re.test(text));
  const paperM = lower.match(/\bpaper\s*(\d)\b|\bp(\d)\b/);
  const ibLevel = lower.match(/\b(sl|hl|standard level|higher level)\b/);
  const level = ibLevel ? (ibLevel[1].startsWith("s") ? "sl" : "hl") : programme?.[2] ?? null;

  const kind: QuestionKind = /\b(mcqs?|multiple[\s-]*choice)\b/.test(lower)
    ? "mcq"
    : /\b(essays?|data[\s-]*response|written|structured|short[\s-]*answer|long)\b/.test(lower)
      ? "written"
      : "any";

  // The topic: what follows "on"/"about"/"covering", up to the next known part.
  const topicM = text.match(/\b(?:on|about|covering|for the topic|topic)\s+(.+?)(?=\s*(?:,|\bfor\b|\bfrom\b|\bin\b|\bat\b|\bworth\b|\bwith\b|\d+\s*marks?|\bpaper\s*\d|\b(?:sl|hl)\b|$))/i);
  let topic = topicM?.[1]?.trim() ?? null;
  if (topic && (PROGRAMMES.some(([re]) => re.test(topic!)) || SUBJECTS.some(([re]) => new RegExp(`^${re.source}$`, "i").test(topic!)))) topic = null;
  if (topic) topic = topic.replace(/^(the|a|an)\s+/i, "").replace(/[.?!]+$/, "") || null;

  const count = countM ? toNumber(countM[1]) : null;
  const totalMarks = totalM ? toNumber(totalM[1]) : null;
  const marksEach = eachM ? toNumber(eachM[1] ?? eachM[2]) : null;

  const asksForQuestions = !!(count || totalMarks || saveAs || add || /\b(questions?|mcqs?|multiple[\s-]*choice|essays?|data[\s-]*response)\b/.test(lower));
  if (!asksForQuestions || (!count && !totalMarks && !topic && !paperM && !add)) {
    return { action: "help", reason: `Sorry, "${text}" isn't one of the requests this box understands.` };
  }
  if ((count && count > 60) || (totalMarks && totalMarks > 250)) {
    return { action: "help", reason: "That's more than one paper holds. Ask for up to 60 questions or 250 marks." };
  }

  return {
    action: "build",
    saveAs,
    count: count && Number.isFinite(count) ? count : null,
    totalMarks: totalMarks && Number.isFinite(totalMarks) ? totalMarks : null,
    marksEach: marksEach && Number.isFinite(marksEach) ? marksEach : null,
    topic,
    programmeId: programme?.[1] ?? null,
    boardId: board?.[1] ?? null,
    subjectId: subject?.[1] === "business" && programme?.[1] === "ib" ? "business-management" : subject?.[1] ?? null,
    level,
    paper: paperM ? `Paper ${paperM[1] ?? paperM[2]}` : null,
    kind,
    add,
  };
}

/** A one-line reading of a request, so the teacher sees what was understood. */
export function describeRequest(r: BuildRequest, names: { programme?: string; subject?: string }): string {
  const what = r.count ? `${r.count} ${r.kind === "mcq" ? "MCQ" : "question"}${r.count === 1 ? "" : "s"}` : r.totalMarks ? `${r.totalMarks} marks of questions` : "Questions";
  return [
    what,
    r.marksEach ? `${r.marksEach} marks each` : null,
    r.topic ? `on ${r.topic}` : null,
    names.programme || names.subject ? `from ${[names.programme, names.subject].filter(Boolean).join(" ")}` : null,
    r.level ? r.level.toUpperCase().replace("FULL", "Full course") : null,
    r.paper,
  ]
    .filter(Boolean)
    .join(", ");
}
