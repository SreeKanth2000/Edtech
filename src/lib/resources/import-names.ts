import type { ResourceCategory } from "./categories";

/**
 * Works out what a book file is from its name, for bulk imports, e.g.
 * "Economics - Course Companion - Jocelyn Blink and Ian Dorton - Third Edition - Oxford 2020.pdf".
 */
export type ParsedBook = {
  subject: "economics" | "business-management";
  level: "SL" | "HL" | null;
  category: ResourceCategory;
  series: string;
  authors: string[];
  edition: number | null;
  publisher: string;
  year: number | null;
  /** e.g. "IB Economics Course Companion (3rd ed.) · Blink & Dorton, Oxford 2020" */
  title: string;
  /** e.g. "ib-economics_course-companion_blink-dorton_oxford-2020_3e.pdf" */
  fileName: string;
};

const ORDINALS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8 };
const SUBJECT_NAME = { economics: "Economics", "business-management": "Business Management" } as const;

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** "ESSENTIALS" → "Essentials", "Skills And Practice" → "Skills and Practice". */
function tidy(s: string): string {
  return s
    .replace(/\b[A-Z]{4,}\b/g, (w) => w[0] + w.slice(1).toLowerCase())
    .replace(/\s+(And|Of|In|For|The|A)\s+/g, (m) => m.toLowerCase())
    .replace(/\s+/g, " ")
    .trim();
}

export const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function categoryOf(name: string): ResourceCategory {
  if (/\bANSWERS\b/.test(name)) return "answers";
  if (/Questions and Answers Pack|Worksheets Pack|Skills and Practice/i.test(name)) return "exam_practice";
  if (/Workbook/i.test(name)) return "workbook";
  if (/Revision Notes|Revision Guide|IB Prepared|Prepare for Success|Nutshell|Essentials/i.test(name)) return "revision";
  if (/Study Guide|Course Preparation|\bGuide\b/i.test(name)) return "study_guide";
  return "textbook";
}

export function parseBookName(original: string): ParsedBook {
  const base = original
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\u201a/g, "é") // "Lomin‚": an é mangled by an old code page
    .replace(/\[[^\]]*\]/g, "")
    .replace(/\([^)]*ebook[^)]*\)/gi, "")
    .trim();
  const parts = base.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  const head = parts[0];

  const subject: ParsedBook["subject"] = /Business/i.test(head) || /Business/i.test(parts[1] ?? "") ? "business-management" : "economics";
  const level: ParsedBook["level"] = /\bSL and HL\b/i.test(head) ? null : /\bHL\b/.test(head) || /^Paper 3\b/i.test(head) ? "HL" : /\bSL\b/.test(head) ? "SL" : null;
  const category = categoryOf(base);

  let rest = parts.slice(1);
  // Trailing "Publisher 2020" (or a bare year).
  let publisher = "";
  let year: number | null = null;
  const last = rest.at(-1);
  const pm = last?.match(/^(.*?)\s*\b((?:19|20)\d{2})$/);
  if (pm) {
    publisher = pm[1].trim();
    year = Number(pm[2]);
    rest = rest.slice(0, -1);
  }
  let edition: number | null = null;
  const em = rest.at(-1)?.match(/^(\w+)\s+Edition$/i);
  if (em) {
    edition = ORDINALS[em[1].toLowerCase()] ?? null;
    rest = rest.slice(0, -1);
  }
  // With a year, the part before it names the authors; descriptors come first.
  let authors: string[] = [];
  if (year !== null && rest.length) {
    authors = rest
      .at(-1)!
      .split(/\s*,\s*|\s+and\s+/)
      .map((a) => a.trim())
      .filter(Boolean);
    rest = rest.slice(0, -1);
  }
  // Whatever the first part says beyond the subject ("Workbook", "in a Nutshell …", "Paper 3").
  const headExtra = head
    .replace(/^IB\s+/i, "")
    .replace(/Business Management|Economics/i, "")
    .replace(/\bSL and HL\b|\bSL\b|\bHL\b/g, "")
    .trim();
  const pieces = rest.filter((p) => p !== "ANSWERS").map(tidy);
  // "Paper 3" introduces what follows ("Paper 3: …"); other words read straight on ("Quantitative Guide").
  let series = [tidy(headExtra), pieces.join(" · ")].filter(Boolean).join(/^Paper \d/i.test(headExtra) ? ": " : " ");
  if (category === "answers") series = series ? `${series} (answers)` : "Answers";

  const surnames = authors.map((a) => a.split(/\s+/).at(-1)!);
  const by = surnames.length > 2 ? `${surnames.slice(0, -1).join(", ")} & ${surnames.at(-1)}` : surnames.join(" & ");
  const subjectName = SUBJECT_NAME[subject];
  const title =
    `IB ${subjectName}${level ? ` ${level}` : ""}${series ? ` ${series}` : ""}${edition ? ` (${ordinal(edition)} ed.)` : ""}` +
    ([by, [publisher, year].filter(Boolean).join(" ")].filter(Boolean).length
      ? ` · ${[by, [publisher, year].filter(Boolean).join(" ")].filter(Boolean).join(", ")}`
      : "");
  const fileName =
    [
      `ib-${subject}${level ? `-${level.toLowerCase()}` : ""}`,
      slugify(series) || category.replace("_", "-"),
      slugify(surnames.join(" ")),
      slugify([publisher, year].filter(Boolean).join(" ")),
      edition ? `${edition}e` : "",
    ]
      .filter(Boolean)
      .join("_") + ".pdf";

  return { subject, level, category, series, authors, edition, publisher, year, title, fileName };
}
