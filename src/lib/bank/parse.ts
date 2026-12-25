import type { PaperQuestionType } from "@/db/schema";

/*
 * Splits past papers into questions and reads answers out of mark schemes and
 * printed answer lists. Plain text rules, no AI: built for the way exam boards
 * lay papers out (numbered questions, (a)/(b) parts, (i)/(ii) sub-parts,
 * "[3]" marks, A–D options), so unusual layouts may need a teacher's tidy-up.
 */

export type Page = { page: number; text: string };

export type ParsedQuestion = {
  /** "3(b)(ii)". */
  number: string;
  position: number;
  prompt: string;
  marks: number;
  type: PaperQuestionType;
  options: string[];
  page: number;
};

/** Running headers and footers that aren't part of any question. */
const NOISE = [
  /©\s*(UCLES|Cambridge|Pearson|IBO|International Baccalaureate)/i,
  /\[?Turn over\]?/i,
  /^BLANK PAGE$/i,
  /DO NOT WRITE IN TH(IS|E) MARGIN/i,
  /Permission to reproduce items/i,
  /^\*?P\d{5}[A-Z]\d{4}\*?$/,
  /^\.{4,}$|^_{3,}$|^…+$/,
  /^Page \d+ of \d+$/i,
  /^\d{4}\/\d{2}\/[A-Z/]+\/\d{2}$/,
];

const isNoise = (line: string) => NOISE.some((r) => r.test(line.trim()));

const ROMAN = "(?:i{1,3}|iv|v|vi{1,3}|ix|x)";
const PART = /^\(([a-h])\)\s*(.*)$/;
const SUB = new RegExp(`^\\((${ROMAN})\\)\\s*(.*)$`);

const marksIn = (text: string) => [...text.matchAll(/\[(\d{1,2})\]|\((\d{1,2})\s*marks?\)/gi)].reduce((n, m) => n + Number(m[1] ?? m[2]), 0);
const stripMarks = (text: string) => text.replace(/\s*\[(\d{1,2})\]/g, "").replace(/\s*\((\d{1,2})\s*marks?\)/gi, "").trim();
const tidy = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^\.{3,}$|^_{3,}$/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** A–D options at the end of a question, each on its own line (letter alone or followed by the text). */
export function splitOptions(text: string): { stem: string; options: string[] } | null {
  const m = text.match(/^([\s\S]*?)\n\s*A\s+([\s\S]+?)\n\s*B\s+([\s\S]+?)\n\s*C\s+([\s\S]+?)\n\s*D\s+([\s\S]+?)\s*$/);
  if (!m) return null;
  const options = m.slice(2, 6).map((o) => o.replace(/\s+/g, " ").trim());
  if (options.some((o) => !o || o.length > 400)) return null;
  return { stem: m[1].trim(), options };
}

export function questionType(prompt: string, marks: number, options: string[]): PaperQuestionType {
  if (options.length === 4) return "mcq";
  if (marks >= 8 || (marks >= 6 && /\b(discuss|evaluate|assess|to what extent|justify)\b/i.test(prompt))) return "long";
  if (/\b(fig(ure)?\.?\s*\d|table\s*\d|extract\s*[a-z\d]|source\s*[a-z\d]|the data)\b/i.test(prompt)) return "data_response";
  return "short";
}

type Line = { text: string; page: number };

function lines(pages: Page[]): Line[] {
  const out: Line[] = [];
  for (const p of pages) for (const raw of p.text.split("\n")) if (raw.trim() && !isNoise(raw)) out.push({ text: raw.trim(), page: p.page });
  return out;
}

/**
 * Splits a question paper (or MCQ paper) into its smallest marked parts.
 * Each part's prompt starts with its question's stem (and its part's stem for
 * a sub-part) so it still makes sense on its own.
 */
export function splitQuestions(pages: Page[]): ParsedQuestion[] {
  type Node = { label: string; text: string[]; page: number };
  const questions: { n: number; stem: Node; parts: { part: Node; subs: Node[] }[] }[] = [];
  let expected = 1;
  let current: (typeof questions)[number] | null = null;
  let part: { part: Node; subs: Node[] } | null = null;
  let sub: Node | null = null;

  for (const { text, page } of lines(pages)) {
    // A new question: its number at the start of a line, in order.
    const q = text.match(/^(\d{1,2})(?:\s+(.*))?$/);
    if (q && Number(q[1]) === expected) {
      expected++;
      current = { n: Number(q[1]), stem: { label: q[1], text: [], page }, parts: [] };
      questions.push(current);
      part = null;
      sub = null;
      const rest = q[2] ?? "";
      const p = rest.match(PART);
      if (p) {
        part = { part: { label: p[1], text: [p[2]], page }, subs: [] };
        current.parts.push(part);
      } else if (rest) current.stem.text.push(rest);
      continue;
    }
    if (!current) continue; // cover page and instructions
    const p = text.match(PART);
    if (p) {
      part = { part: { label: p[1], text: [], page }, subs: [] };
      current.parts.push(part);
      sub = null;
      const s = p[2].match(SUB);
      if (s) {
        sub = { label: s[1], text: [s[2]], page };
        part.subs.push(sub);
      } else if (p[2]) part.part.text.push(p[2]);
      continue;
    }
    const s = text.match(SUB);
    if (s && part) {
      sub = { label: s[1], text: [s[2]], page };
      part.subs.push(sub);
      continue;
    }
    (sub ?? part?.part ?? current.stem).text.push(text);
  }

  const out: ParsedQuestion[] = [];
  const push = (number: string, prompt: string, page: number) => {
    const text = prompt.trim();
    const marks = marksIn(text);
    const opts = splitOptions(stripMarks(text));
    if (!opts && marks === 0) return; // instructions, headings, blank answer space
    const body = opts ? opts.stem : stripMarks(text);
    const options = opts?.options ?? [];
    out.push({ number, position: out.length, prompt: body, marks: Math.max(marks, 1), type: questionType(body, marks, options), options, page });
  };
  for (const q of questions) {
    const stem = tidy(q.stem.text.join("\n")).slice(0, 1500);
    if (q.parts.length === 0) {
      push(String(q.n), stem, q.stem.page);
      continue;
    }
    for (const { part: pt, subs } of q.parts) {
      const partText = tidy(pt.text.join("\n"));
      if (subs.length === 0) push(`${q.n}(${pt.label})`, [stem, partText].filter(Boolean).join("\n\n"), pt.page);
      else for (const sb of subs) push(`${q.n}(${pt.label})(${sb.label})`, [stem, partText, tidy(sb.text.join("\n"))].filter(Boolean).join("\n\n"), sb.page);
    }
  }
  return out;
}

/** "1 (a) (ii)" / "1a(ii)" / "1(a)(ii)" → "1(a)(ii)". */
export function normaliseNumber(label: string): string {
  const m = label.replace(/\s+/g, "").match(new RegExp(`^(\\d{1,2})(?:\\(?([a-h])\\)?)?(?:\\((${ROMAN})\\))?$`));
  if (!m) return label.replace(/\s+/g, "");
  return `${m[1]}${m[2] ? `(${m[2]})` : ""}${m[3] ? `(${m[3]})` : ""}`;
}

/**
 * An MCQ answer key: "1 B 1", "2 D 1" rows (Cambridge), "1. B", "1) B" or
 * "1 – B" lists. Returns question number → option index (A=0). Needs at least
 * three answers so stray "3 A" text isn't mistaken for a key.
 */
export function readAnswerKey(text: string): Map<number, number> {
  const key = new Map<number, number>();
  for (const m of text.matchAll(/(?:^|\n|\s)(\d{1,3})\s*[.):–-]?\s*([A-D])(?:\s+1)?(?=\s|$|[,;])/g)) {
    const n = Number(m[1]);
    if (!key.has(n)) key.set(n, "ABCD".indexOf(m[2]));
  }
  return key.size >= 3 ? key : new Map();
}

/**
 * A written mark scheme: question label → its marking guidance. Rows start
 * with a label like "1(a)", "1(a)(ii)" or "2"; the guidance runs to the next
 * label. The trailing mark total in the row is dropped.
 */
export function readMarkScheme(pages: Page[]): Map<string, { text: string; page: number }> {
  const out = new Map<string, { text: string; page: number }>();
  const label = new RegExp(`^(\\d{1,2})\\s*(\\(\\s*[a-h]\\s*\\)|[a-h](?=\\s|\\())?\\s*(\\(\\s*${ROMAN}\\s*\\))?(?:\\s+(.*))?$`);
  let cur: { key: string; text: string[]; page: number } | null = null;
  let lastQ = 0;
  const flush = () => {
    if (!cur) return;
    const text = tidy(cur.text.join("\n")).replace(/\s+\d{1,2}$/, "");
    if (text && !out.has(cur.key)) out.set(cur.key, { text: text.slice(0, 6000), page: cur.page });
    cur = null;
  };
  for (const { text, page } of lines(pages)) {
    if (/^Question\s+Answer\s+Marks/i.test(text)) continue;
    const m = text.match(label);
    if (m) {
      const n = Number(m[1]);
      const hasPart = Boolean(m[2]);
      // A bare number only counts as a new question if it's the next one.
      if (hasPart ? n >= lastQ && n <= lastQ + 1 : n === lastQ + 1) {
        flush();
        lastQ = n;
        cur = { key: normaliseNumber(`${m[1]}${m[2] ?? ""}${m[3] ?? ""}`), text: m[4] ? [m[4]] : [], page };
        continue;
      }
    }
    cur?.text.push(text);
  }
  flush();
  return out;
}

/** The answer list printed in a topic-wise MCQ file (after a heading like "Answers"), and the pages before it. */
export function splitAnswerSection(pages: Page[]): { questions: Page[]; key: Map<number, number> } {
  const i = pages.findIndex((p) => /^\s*(answers?|answer key|key)\s*$/im.test(p.text));
  if (i === -1) {
    // Maybe the key is on the last page without a heading.
    const last = pages.at(-1);
    const key = last ? readAnswerKey(last.text) : new Map<number, number>();
    return key.size >= 5 && last ? { questions: pages.slice(0, -1), key } : { questions: pages, key: new Map() };
  }
  const head = pages[i].text.split(/^\s*(?:answers?|answer key|key)\s*$/im);
  const before = head[0].trim() ? [{ page: pages[i].page, text: head[0] }] : [];
  return { questions: [...pages.slice(0, i), ...before], key: readAnswerKey(pages.slice(i).map((p) => p.text).join("\n")) };
}

const STOP = new Set(
  "the and for with that this from what which when where how why are was were has have had its their there these those into than then them they your you our also such each other more most much many some only very will would should could about between explain state define identify describe calculate discuss evaluate analyse assess using given figure table extract source marks mark answer".split(" "),
);

export function keywords(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? []).filter((w) => !STOP.has(w)))];
}

/** The syllabus topic a question is most about (most shared keywords), or null. */
export function mapTopic(prompt: string, topics: string[]): string | null {
  const words = new Set(keywords(prompt).map(stem));
  let best: { topic: string; score: number } | null = null;
  for (const topic of topics) {
    const tw = keywords(topic).map(stem);
    const score = tw.filter((w) => words.has(w)).length / Math.max(Math.sqrt(tw.length), 1);
    if (score > 0 && (!best || score > best.score)) best = { topic, score };
  }
  return best?.topic ?? null;
}

/** A light stemmer so "inflationary" matches "inflation" and "markets" matches "market". */
export function stem(w: string): string {
  return w.replace(/(ies|ied)$/, "y").replace(/(ational|ation|ations|ary|ive|ing|ed|es|s)$/, "") || w;
}
