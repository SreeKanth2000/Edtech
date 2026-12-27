/*
 * Checks every generated quiz question and test part before a teacher sees it:
 * no exam instructions or cover-page text, nothing copied word for word from
 * the resources, four distinct options with one correct answer and a one-line
 * reason that points at it, marks and a mark scheme on every part. Items that
 * fail are written again once; what still fails is left out.
 *
 * Also cleans past-paper text (headers, codes, answer lines) before it is
 * shown or used as a format example.
 */

/** Exam furniture that must never appear in a question: instructions, cover pages, headers, codes, answer lines. */
const FURNITURE: RegExp[] = [
  /instructions to candidates/i,
  /information for candidates/i,
  /write your (name|candidate|session|centre)/i,
  /(candidate|session|centre) number/i,
  /do not open (this|the) (examination )?(paper|booklet)/i,
  /until (you are )?(instructed|told) to do so/i,
  /answer (all|two|three|four|one|any) (of the )?questions?/i,
  /maximum mark for this (examination|paper)/i,
  /this (question )?paper (consists|contains|has)/i,
  /permitted (access to )?a calculator/i,
  /continues? on the (following|next) page/i,
  /\(question \d+ continued\)/i,
  /question \d+ continued/i,
  /turn over/i,
  /blank page/i,
  /\b\d+\s+pages\b/i,
  /in the spaces? provided/i,
  /you must show all (your )?working/i,
  /\b(SPEC|M\d{2}|N\d{2})\/\d\/[A-Z]{3,}/, // IB paper codes: SPEC/3/ECONO/HP3/…
  /\b[0-9]{4}\/[0-9]{2}\/[A-Z]\/[A-Z]\/\d{2}\b/, // Cambridge: 0455/12/M/J/23
  /\[\s*turn over\s*\]/i,
  /©\s*(IBO|UCLES|Cambridge|Pearson|International Baccalaureate)/i,
  /\.{8,}|…\.{4,}|_{8,}/, // answer lines
  /^\s*-\s*\d+\s*-\s*$/m, // page numbers "- 2 -"
];

/** Wording that leans on documents the student can't see. */
const SOURCE_TALK =
  /\b(according to (the )?(passages?|texts?|extracts?|guides?|textbooks?|sources?|resources?|documents?|notes)|in the (passages?|extracts?|texts?)\b|the (passages?|extracts?) (says?|states?|describes?|shows?)|the (quantitative )?guide (says|states|describes)|as (stated|described|mentioned) in the)\b/i;

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9%$€£.\s]/g, " ")
    .replace(/\.(?!\d)/g, " ")
    .split(/\s+/)
    .filter(Boolean);
const normal = (s: string) => words(s).join(" ");

export function hasFurniture(text: string): boolean {
  return FURNITURE.some((r) => r.test(text));
}

export function talksAboutSources(text: string): boolean {
  return SOURCE_TALK.test(text);
}

/** True when `run` or more words in a row of `text` appear, word for word, in one of the passages. */
export function copiedFrom(text: string, passages: string[], run = 12): boolean {
  const w = words(text);
  if (w.length < run) return false;
  const bodies = passages.map(normal);
  for (let i = 0; i + run <= w.length; i++) {
    const piece = ` ${w.slice(i, i + run).join(" ")} `;
    if (bodies.some((b) => ` ${b} `.includes(piece))) return true;
  }
  return false;
}

const STOP = new Set("the a an of to in on and or for is are was were be by with as at from that this it its which their than into".split(" "));
const keyWords = (s: string) => new Set(words(s).filter((w) => w.length > 2 && !STOP.has(w)));

/** Which option a reason talks about most (-1 when it's unclear). */
export function optionTheReasonPointsAt(explanation: string, options: string[]): number {
  const why = keyWords(explanation);
  const scores = options.map((o) => [...keyWords(o)].filter((w) => why.has(w)).length);
  const best = Math.max(...scores);
  if (best < 2) return -1;
  const top = scores.filter((s) => s === best).length;
  return top === 1 ? scores.indexOf(best) : -1;
}

export type QuizItem = { prompt: string; options: string[]; correct: number; explanation: string };

/** Problems with one quiz question (empty when it's fine). `passages` are the resources it was written from. */
export function checkQuizQuestion(q: QuizItem, passages: string[] = []): string[] {
  const problems: string[] = [];
  const all = [q.prompt, ...q.options, q.explanation];
  if (all.some(hasFurniture)) problems.push("contains exam instructions, cover-page text or answer lines");
  if (talksAboutSources(q.prompt) || talksAboutSources(q.explanation)) problems.push("refers to the passages instead of standing on its own");
  const promptWords = words(q.prompt).length;
  if (promptWords < 3 || promptWords > 40 || q.prompt.length > 300) problems.push("the question isn't short and clear");
  if (q.options.length !== 4) problems.push("doesn't have exactly four options");
  if (q.options.some((o) => !o.trim() || o.length > 140)) problems.push("has an empty or overlong option");
  if (new Set(q.options.map(normal)).size !== q.options.length) problems.push("has two options that are the same");
  if (q.options.some((o) => /\b(all|none|both) of (the|these) (above|options)\b/i.test(o))) problems.push("uses an 'all/none of the above' option");
  if (!Number.isInteger(q.correct) || q.correct < 0 || q.correct >= q.options.length) problems.push("has no valid correct answer");
  if (!q.explanation.trim() || /\n/.test(q.explanation.trim()) || q.explanation.length > 260) problems.push("the reason isn't one line");
  else {
    const pointed = optionTheReasonPointsAt(q.explanation, q.options);
    if (pointed !== -1 && pointed !== q.correct) problems.push("the reason points to a different option than the one marked correct");
  }
  if (passages.length && (copiedFrom(q.prompt, passages) || q.options.some((o) => copiedFrom(o, passages, 14)) || copiedFrom(q.explanation, passages, 16))) {
    problems.push("copies the resources word for word");
  }
  return problems;
}

/**
 * Puts the correct answers in an even spread over A–D (the AI tends to favour one letter):
 * question i's answer moves to B, A, D, C, B, … and the other options keep their order.
 */
export function spreadAnswers<T extends QuizItem>(questions: T[]): T[] {
  return questions.map((q, i) => {
    if (q.options.length !== 4) return q;
    const target = (i * 3 + 1) % 4; // B, A, D, C, B, …: no visible pattern in a short quiz
    const right = q.options[q.correct];
    const rest = q.options.filter((_, k) => k !== q.correct);
    const options = [...rest.slice(0, target), right, ...rest.slice(target)];
    return { ...q, options, correct: target };
  });
}

export type TestTable = { columns: string[]; rows: string[][] };
export type TestPartItem = { prompt: string; marks: number; markScheme: string };
export type TestQuestionItem = { context: string; table: TestTable | null; parts: TestPartItem[] };

/** Problems with one written-test question (its context, data and parts). */
export function checkTestQuestion(q: TestQuestionItem, passages: string[] = []): string[] {
  const problems: string[] = [];
  const cells = q.table ? [...q.table.columns, ...q.table.rows.flat()] : [];
  if ([q.context, ...cells, ...q.parts.flatMap((p) => [p.prompt, p.markScheme])].some(hasFurniture)) problems.push("contains exam instructions, cover-page text or answer lines");
  if (talksAboutSources(q.context) || q.parts.some((p) => talksAboutSources(p.prompt))) problems.push("refers to the passages instead of standing on its own");
  if (q.context.length > 1200) problems.push("the context is too long");
  if (q.table && (!q.table.columns.length || q.table.rows.some((r) => r.length !== q.table!.columns.length))) problems.push("the data table is malformed");
  if (!q.parts.length || q.parts.length > 6) problems.push("needs between one and six parts");
  if (q.parts.some((p) => !p.prompt.trim() || p.prompt.length > 500)) problems.push("has an empty or overlong part");
  if (q.parts.some((p) => !Number.isInteger(p.marks) || p.marks < 1 || p.marks > 30)) problems.push("a part has no marks");
  if (q.parts.some((p) => !p.markScheme.trim())) problems.push("a part has no mark scheme");
  if (passages.length && (copiedFrom(q.context, passages) || q.parts.some((p) => copiedFrom(p.prompt, passages)))) problems.push("copies the resources word for word");
  return problems;
}

/** Past-paper text without its exam furniture: instruction lines, headers, codes, page numbers and answer lines. */
export function cleanExamText(text: string): string {
  return text
    .split("\n")
    // Answer lines go first, so a question that ends in "......" keeps its words.
    .map((line) => line.replace(/\.{4,}|…\.{3,}|_{4,}/g, "").trimEnd())
    .filter((line) => !FURNITURE.some((r) => r.test(line)))
    .filter((line, i, all) => line.trim() || (i > 0 && all[i - 1].trim()))
    .join("\n")
    .trim();
}
