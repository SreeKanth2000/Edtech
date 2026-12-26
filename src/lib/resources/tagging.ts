/*
 * Sorting Library files into each course's chapters, lessons and textbooks,
 * from their titles, file names and the folders they came from. Pure rules
 * (no database), used by scripts/tag-library.mts and tested in
 * tests/library-tagging.test.ts.
 *
 * A file gets a chapter when its unit tag or its words point clearly to one
 * chapter of its course. Past papers, mark schemes and whole books cover the
 * whole course, so they keep no chapter on purpose. Anything else left
 * without a chapter is reported as unmatched.
 */

/** Syllabus units for the courses the catalogue has no topic list for (Cambridge 0450 and 9609 sections). */
export const SYLLABUS_UNITS: Record<string, string[]> = {
  "igcse-business-studies": [
    "Unit 1: Understanding business activity",
    "Unit 2: People in business",
    "Unit 3: Marketing",
    "Unit 4: Operations management",
    "Unit 5: Financial information and decisions",
    "Unit 6: External influences on business activity",
  ],
  "a-level-business": [
    "Unit 1: Business and its environment",
    "Unit 2: Human resource management",
    "Unit 3: Marketing",
    "Unit 4: Operations management",
    "Unit 5: Finance and accounting",
  ],
};

type Theme =
  | "intro"
  | "market"
  | "micro_gov"
  | "firms"
  | "macro"
  | "macro_policy"
  | "development"
  | "global"
  | "b_intro"
  | "b_hr"
  | "b_finance"
  | "b_marketing"
  | "b_operations"
  | "b_external";

/** Words that point to each theme (matched as word starts, case-insensitive). */
const WORDS: Record<Theme, string[]> = {
  intro: ["scarcity", "opportunity cost", "production possibilit", "ppc", "ppf", "factors of production", "economic system", "basic economic problem", "introduction to economics", "positive and normative", "economic methodology"],
  market: ["demand", "supply", "elasticit", "ped", "yed", "xed", "pes", "equilibrium", "price mechanism", "consumer surplus", "producer surplus", "maximum price", "minimum price", "price control", "behavioural economics", "behavioral economics", "competitive market"],
  micro_gov: ["market failure", "externalit", "public good", "merit good", "demerit good", "information failure", "asymmetric information", "subsid", "indirect tax", "government intervention", "common pool", "tragedy of the commons"],
  firms: ["firm", "costs of production", "revenue", "market structure", "monopol", "oligopol", "perfect competition", "economies of scale", "market power", "money", "banking", "household", "saving", "wage", "trade union", "labour", "labor", "division of labour"],
  macro: ["aggregate demand and supply", "gdp", "national income", "inflation", "deflation", "unemployment", "economic growth", "aggregate demand", "aggregate supply", "ad as", "ad-as", "macroeconomic", "circular flow", "business cycle", "keynes", "multiplier", "income distribution", "inequality"],
  macro_policy: ["fiscal", "direct tax", "monetary", "supply-side", "supply side polic", "interest rate", "central bank", "government budget"],
  development: ["development", "poverty", "population", "living standards", "standard of living", "hdi", "developing econom"],
  global: ["international trade", "trade", "exchange rate", "balance of payments", "current account", "protection", "tariff", "tarrif", "quota", "globalisation", "globalization", "economic integration", "terms of trade", "free trade", "comparative advantage", "absolute advantage", "foreign direct investment"],
  b_intro: ["business activity", "enterprise", "entrepreneur", "business objective", "objectives", "stakeholder", "types of business", "sole trader", "partnership", "legal structure", "business organisation", "business organization", "size of business", "business growth", "merger", "takeover", "economic sector", "introduction to business", "social enterprise", "multinational", "business plan"],
  b_hr: ["human resource", "hrm", "motivation", "leadership", "management style", "recruitment", "training", "organisational structure", "organizational structure", "organisation chart", "communication", "workforce planning", "employee", "industrial relations", "appraisal", "organisational culture", "organizational culture"],
  b_finance: ["finance", "financial", "accounts", "accounting", "cash flow", "cashflow", "ratio", "budget", "investment appraisal", "depreciation", "income statement", "balance sheet", "statement of financial position", "sources of finance", "working capital", "liquidity", "profitability", "final accounts", "payback", "npv", "average rate of return"],
  b_marketing: ["marketing", "market research", "segmentation", "targeting", "positioning", "product", "pricing", "promotion", "distribution", "branding", "brand", "4ps", "7ps", "marketing mix", "sales forecast", "e-commerce", "packaging", "advertising"],
  b_operations: ["operations", "production method", "lean", "quality", "kaizen", "just in time", "jit", "location", "inventory", "stock control", "supply chain", "capacity", "crisis management", "research and development", "innovation", "outsourcing", "break-even", "breakeven", "break even", "productivity", "critical path", "project management"],
  b_external: ["external influence", "government economic", "economic polic", "environmental", "ethic", "international business", "exchange rate", "pestle", "steeple"],
};

/** For each course, which chapter (by position, 1-based) each theme belongs to. */
const COURSE_THEMES: Record<string, Partial<Record<Theme, number>>> = {
  "ib-economics": { intro: 1, market: 2, micro_gov: 2, firms: 2, macro: 3, macro_policy: 3, development: 4, global: 4 },
  "igcse-economics": { intro: 1, market: 2, micro_gov: 2, firms: 3, macro: 4, macro_policy: 4, development: 5, global: 6 },
  "a-level-economics": { intro: 1, market: 2, micro_gov: 3, firms: 2, macro: 4, macro_policy: 5, development: 6, global: 6 },
  "ib-business-management": { b_intro: 1, b_external: 1, b_hr: 2, b_finance: 3, b_marketing: 4, b_operations: 5 },
  "igcse-business-studies": { b_intro: 1, b_hr: 2, b_marketing: 3, b_operations: 4, b_finance: 5, b_external: 6 },
  "a-level-business": { b_intro: 1, b_external: 1, b_hr: 2, b_marketing: 3, b_operations: 4, b_finance: 5 },
};

const norm = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/[_\\/.()[\],;:|·–—-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;

/** How strongly a text points to each chapter position of a course (more matching words = stronger). */
export function chapterScores(courseSlug: string, text: string): Map<number, number> {
  const map = COURSE_THEMES[courseSlug];
  const scores = new Map<number, number>();
  if (!map) return scores;
  let t = norm(text);
  // Longest phrases first, each consuming its words: "aggregate demand" counts once, not also as "demand".
  const phrases = (Object.entries(map) as [Theme, number][])
    .flatMap(([theme, position]) => WORDS[theme].map((w) => ({ w: norm(w).trim(), position })))
    .sort((a, b) => b.w.length - a.w.length);
  for (const { w, position } of phrases) {
    if (!t.includes(` ${w}`)) continue;
    scores.set(position, (scores.get(position) ?? 0) + 1);
    t = t.split(` ${w}`).join(` ${"_".repeat(w.length)}`);
  }
  return scores;
}

export type ChapterRef = { id: string; position: number; title: string };

/**
 * The chapter a file belongs to: its unit tag when it names a chapter, else
 * the one chapter its words point to most. Null when nothing points to a
 * chapter, or two chapters score the same (ambiguous: better none than wrong).
 */
export function chapterFor(courseSlug: string, chapters: ChapterRef[], file: { unit: string | null; title: string; path?: string | null }): ChapterRef | null {
  if (file.unit) {
    const u = file.unit.toLowerCase();
    const named = chapters.find((c) => c.title.toLowerCase().includes(u));
    if (named) return named;
  }
  // "Unit 4 review", "Questions Unit 3": the unit number names the chapter.
  const unitNo = /\bunit\s*(\d{1,2})\b/i.exec(file.title)?.[1];
  if (unitNo) {
    const byNumber = chapters.find((c) => c.position === Number(unitNo));
    if (byNumber) return byNumber;
  }
  const scores = chapterScores(courseSlug, `${file.title} ${file.path ?? ""}`);
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  if (!ranked.length || (ranked[1] && ranked[1][1] === ranked[0][1])) return null;
  return chapters.find((c) => c.position === ranked[0][0]) ?? null;
}

/** The lesson of the chapter whose title the file's words contain (longest title wins), if any. */
export function lessonFor(lessons: { id: string; title: string }[], file: { title: string; path?: string | null }) {
  const t = norm(`${file.title} ${file.path ?? ""}`);
  const hits = lessons.filter((l) => norm(l.title).trim().length >= 4 && t.includes(norm(l.title)));
  return hits.sort((a, b) => b.title.length - a.title.length)[0] ?? null;
}

/**
 * The textbook a file is: textbooks always; workbooks, study and revision
 * guides when they're whole books (many pages). Loose pages, worksheets and
 * papers aren't books. The title's first part names the book.
 */
export function bookTitleFor(file: { category: string; title: string; pagesTotal: number | null; paperKind: string | null }): string | null {
  if (file.paperKind) return null;
  const wholeGuide = ["workbook", "study_guide", "revision"].includes(file.category) && (file.pagesTotal ?? 0) >= 80;
  if (file.category !== "textbook" && !wholeGuide) return null;
  if (/\bpage\s+\d+\b/i.test(file.title)) return null; // a page cut out of a book
  return file.title.trim().slice(0, 200) || null;
}

/** Files that cover the whole course by nature (no chapter expected): papers, mark schemes, exam practice and books. */
export const coversWholeCourse = (file: { category: string; paperKind: string | null; bookTitle: string | null }) =>
  Boolean(file.paperKind || file.bookTitle || file.category === "exam_practice" || file.category === "answers" || file.category === "textbook");
