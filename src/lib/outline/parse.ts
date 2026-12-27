/*
 * Reads a textbook's table of contents into chapters (units) and their lessons, with plain rules.
 * Works on the extracted text of the first pages. Books with a numbered contents page parse well:
 *
 *   Unit 1: Introduction to business management
 *   1.1 What is a business?            12
 *   1.2 Types of business entities     24
 *
 * When the rules can't find a clear contents page (scanned books, unnumbered chapters), parseContents
 * returns null and the caller may ask the AI to read it instead.
 */

export type Outline = { chapters: { title: string; lessons: string[] }[] };

/** Words that PDF text extraction often breaks where the letters "fi" or "fl" were joined (ligatures). */
const LIGATURES: [RegExp, string][] = [
  [/\bCash ow/g, "Cash flow"],
  [/\b(\w*)ow\s+of\s+funds/gi, "$1flow of funds"],
  [/\bPro\s?tability/g, "Profitability"],
  [/\bpro\s?tability/g, "profitability"],
  [/\bPro\s?t\b/g, "Profit"],
  [/\bpro\s?t\b/g, "profit"],
  [/\b nance\b/g, " finance"],
  [/^nance\b/g, "Finance"],
  [/\bFinan cial\b/g, "Financial"],
  [/\b nancial\b/g, " financial"],
  [/\bef ciency\b/g, "efficiency"],
  [/\bEf ciency\b/g, "Efficiency"],
  [/\bin ation\b/g, "inflation"],
  [/\bIn ation\b/g, "Inflation"],
  [/\bde ation\b/g, "deflation"],
  [/\bDe ation\b/g, "Deflation"],
  [/\bscal policy\b/g, "fiscal policy"],
  [/\bFiscal\b/g, "Fiscal"],
  [/\bmar ket\b/g, "market"],
];

export function fixLigatures(s: string): string {
  let out = s;
  for (const [re, to] of LIGATURES) out = out.replace(re, to);
  return out.replace(/\s{2,}/g, " ").trim();
}

const CHAPTER = /^(?:unit|chapter|topic|section|part|module)\s+(\d{1,2})\s*[:.\-–—]?\s+(.{3,})$/i;
const LESSON = /^(\d{1,2})\.(\d{1,2})\s+(.{3,})$/;
/** A trailing page number, with or without dot leaders. */
const PAGE = /(?:\s*\.{2,}\s*|\s+)(\d{1,4})\s*$/;

function clean(title: string) {
  return fixLigatures(title.replace(PAGE, "").replace(/\s*\.{2,}\s*$/, "").replace(/[\s:–—-]+$/, ""));
}

/** Chapters and lessons from contents-page text, or null when there isn't a clear numbered contents page. */
export function parseContents(text: string): Outline | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const heads = new Map<number, string>();
  const lessons = new Map<number, { key: string; title: string }[]>();
  const seen = new Set<string>();
  let last: { title: string } | null = null;

  for (const line of lines) {
    const ch = CHAPTER.exec(line);
    if (ch) {
      const n = Number(ch[1]);
      if (!heads.has(n)) heads.set(n, clean(ch[2]));
      last = null;
      continue;
    }
    const ls = LESSON.exec(line);
    if (ls) {
      const n = Number(ls[1]);
      const key = `${n}.${Number(ls[2])}`;
      // The same numbers come back as headings inside the book: keep the contents page's first listing.
      if (seen.has(key)) {
        last = null;
        continue;
      }
      seen.add(key);
      const entry = { key, title: clean(ls[3]) };
      lessons.set(n, [...(lessons.get(n) ?? []), entry]);
      last = PAGE.test(ls[3]) ? null : entry;
      continue;
    }
    // A lesson title that wrapped onto the next line (lower-case start, ends in its page number).
    if (last && /^[a-z(]/.test(line) && line.length < 80) {
      last.title = clean(`${last.title} ${line}`);
      if (PAGE.test(line)) last = null;
      continue;
    }
    last = null;
  }

  const numbers = [...new Set([...heads.keys(), ...lessons.keys()])].sort((a, b) => a - b);
  const chapters = numbers
    .filter((n) => heads.has(n))
    .map((n) => ({ title: heads.get(n)!, lessons: (lessons.get(n) ?? []).map((l) => l.title).filter((t) => t.length >= 3) }));
  const lessonCount = chapters.reduce((n, c) => n + c.lessons.length, 0);
  if (chapters.length < 2 || lessonCount < 4) return null;
  return { chapters };
}

/** The publication year in a book's title ("… 2nd edition, Oxford 2022"), for picking the latest edition. */
export function editionYear(title: string): number {
  const years = [...title.matchAll(/\b(19[5-9]\d|20[0-4]\d)\b/g)].map((m) => Number(m[1]));
  return years.length ? Math.max(...years) : 0;
}

/** A title compared loosely: case, punctuation and spacing ignored. */
export function sameTitle(a: string, b: string) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return norm(a) === norm(b);
}
