import { paperInfo } from "../bank/names";

/*
 * Sorting a teacher's resources folder into courses, from where each file sits and what it's called.
 * Pure (no file access), so the rules are tested; scripts/plan-folder-import.mts does the reading.
 *
 *   Economics\HL\Paper 2\2024 May TZ1 - Economics HL and SL Paper 2 - Question paper.pdf
 *     → IB Economics · "IB Economics · May 2024 · TZ1 · Paper 2 (HL and SL) · Question paper"
 *   ...\3. Past Papers BM\2018\May\Business_management_paper_1__HL_markscheme.pdf
 *     → IB Business Management · "IB Business Management · May 2018 · Paper 1 (HL) · Mark scheme"
 */

export type FolderCourse = "ib-economics" | "ib-business-management" | "igcse-economics" | "igcse-business-studies" | "a-level-economics" | "a-level-business";

/** The courses a folder can feed, with the catalogue entry each one is linked to. */
export const FOLDER_COURSES: Record<FolderCourse, { title: string; subject: string; offeringId: string; level: string | null; summary: string }> = {
  "ib-economics": { title: "IB Economics", subject: "Economics", offeringId: "ib-economics", level: null, summary: "" },
  "ib-business-management": { title: "IB Business Management", subject: "Business Management", offeringId: "ib-business-management", level: null, summary: "" },
  "igcse-economics": {
    title: "IGCSE Economics",
    subject: "Economics",
    offeringId: "igcse-economics-cie",
    level: "full",
    summary: "Cambridge IGCSE Economics (0455): the basic economic problem, markets, government and the macroeconomy, and international trade.",
  },
  "igcse-business-studies": {
    title: "IGCSE Business Studies",
    subject: "Business",
    offeringId: "igcse-business-cie",
    level: "full",
    summary: "Cambridge IGCSE Business (0264, formerly Business Studies 0450): people, marketing, operations and finance.",
  },
  "a-level-economics": {
    title: "AS & A Level Economics",
    subject: "Economics",
    offeringId: "a-level-economics-cie",
    level: null,
    summary: "Cambridge International AS & A Level Economics (9708): AS and full A Level.",
  },
  "a-level-business": {
    title: "AS & A Level Business",
    subject: "Business",
    offeringId: "a-level-business-cie",
    level: null,
    summary: "Cambridge International AS & A Level Business (9609): AS and full A Level.",
  },
};

export type FolderCategory = "textbook" | "study_guide" | "revision" | "workbook" | "exam_practice" | "answers" | "other";

export type PlannedFile =
  | { skip: string }
  | {
      skip?: undefined;
      course: FolderCourse;
      title: string;
      /** The tidy name the file is stored and downloaded under. */
      fileName: string;
      category: FolderCategory;
      level: string | null;
      /** Unit number for the course's "Unit N: …" chapter, when the folder or name says. */
      unit: number | null;
    };

export const SUPPORTED = new Set(["pdf", "docx", "pptx", "txt"]);

const BM = /\bbm\b|business[\s_-]*(?:and[\s_-]*)?management/i;
const BM_UNITS: [RegExp, number][] = [
  [/^introduction$/i, 1],
  [/^hrm$/i, 2],
  [/^finance$/i, 3],
  [/^mktg$|^marketing$/i, 4],
  [/^operations mgmt$/i, 5],
];

/** Where a file goes, or why it's left out. `rel` is the path inside the folder, with \ or /. */
export function planFile(rel: string): PlannedFile {
  const parts = rel.split(/[\\/]+/).filter(Boolean);
  const base = parts[parts.length - 1];
  const dirs = parts.slice(0, -1);
  const ext = base.includes(".") ? base.slice(base.lastIndexOf(".") + 1).toLowerCase() : "";
  const stem = base.slice(0, base.length - ext.length - (ext ? 1 : 0));

  if (dirs[0]?.toLowerCase() === "student work") return { skip: "Private student work (its own note says never to copy it to the website)" };
  if (dirs.length === 0) return { skip: "Planning file, not teaching material" };
  if (!["economics", "business management", "igcse", "as and a level"].includes(dirs[0].toLowerCase())) return { skip: "Not a subject folder (tools, code and drafts)" };
  if (ext === "doc") return { skip: "Old Word format (.doc): save it as .docx to include it" };
  if (!SUPPORTED.has(ext)) return { skip: `Not a teaching document (.${ext || "no type"})` };

  const top = dirs[0].toLowerCase();
  const pathText = dirs.join(" ");
  const isBm = BM.test(stem) || /\bbm\b/i.test(pathText) || top === "business management";
  let course: FolderCourse | null = null;
  if (top === "igcse") course = /business/i.test(dirs[1] ?? "") ? "igcse-business-studies" : "igcse-economics";
  else if (top === "as and a level") course = /business/i.test(dirs[1] ?? "") ? "a-level-business" : "a-level-economics";
  else if (/\ba[\s_-]*level\b/i.test(stem.replace(/\bas\b/gi, ""))) course = /business/i.test(stem) ? "a-level-business" : "a-level-economics";
  else if (top === "economics" || top === "business management") course = isBm && !(/economics/i.test(stem) && !BM.test(stem)) ? "ib-business-management" : "ib-economics";
  if (!course) return { skip: "Not in a subject folder" };

  // IB's own file names carry no date: take it from the folders ("2018\May", "Nov 2024 IB papers").
  const named = officialIbName(stem, parts);
  const info = paperInfo(named ?? stem);
  const oldSyllabus = dirs.some((d) => /old syllabus/i.test(d));
  // A bare page number ("431-431") says nothing: name it after its folder.
  const pageOnly = stem.match(/^(\d+)(?:-\d+)?$/);
  const plainTitle = pageOnly ? `${tidy(dirs[dirs.length - 1])}, page ${pageOnly[1]}` : tidy(stem);
  const title = paperTitleFor(course, named ?? stem, info) ?? plainTitle + (oldSyllabus ? " (old syllabus)" : "");

  const levelFromName = /\bhl\s*(?:and|&)\s*sl\b|hlsl/i.test(named ?? stem) ? null : /\bhl\b/i.test((named ?? stem).replace(/_/g, " ")) ? "hl" : /\bsl\b/i.test((named ?? stem).replace(/_/g, " ")) ? "sl" : undefined;
  const levelFromFolder = dirs.some((d) => /^as level$/i.test(d)) ? "as" : dirs.some((d) => /^hl$/i.test(d)) ? "hl" : dirs.some((d) => /^sl$/i.test(d)) ? "sl" : null;
  const isPaper = !!info.kind || /pre.?released|case study$/i.test(named ?? stem);
  const level = levelFromName !== undefined ? levelFromName : isPaper && course.startsWith("ib-") ? null : levelFromFolder;

  return {
    course,
    title,
    fileName: slug(named ?? stem) + "." + ext,
    category: categoryOf(named ?? stem, dirs, info.kind),
    level,
    unit: unitOf(course, stem, dirs),
  };
}

/** "Business_management_paper_1__TZ1_HL_markscheme" in "2023\May" → "2023 May TZ1 - BM HL Paper 1 - Markscheme". */
function officialIbName(stem: string, parts: string[]): string | null {
  const m = stem.replace(/\s+/g, "_").match(/(?:^|_)(business_(?:and_)?management|economics)_paper_(\d)_+(?:(tz\d)_+)?(case_study_hlsl|hlsl|hl|sl)(_markscheme)?/i);
  if (!m) return null;
  const [, subj, paper, tz, lvl, ms] = m;
  const where = [...parts.slice(0, -1), stem].join(" ");
  const year = where.match(/\b(20\d{2})\b/)?.[1];
  const session = /\bnov(?:ember)?\b/i.test(where) ? "Nov" : /\bmay\b/i.test(where) ? "May" : null;
  if (!year || !session) return null;
  const subject = /business/i.test(subj) ? "BM" : "Economics";
  const caseStudy = /case_study/i.test(lvl);
  const level = caseStudy || /hlsl/i.test(lvl) ? "HL and SL" : lvl.toUpperCase();
  const part = caseStudy ? "Case study" : ms ? "Markscheme" : "Question paper";
  return `${year} ${session}${tz ? ` ${tz.toUpperCase()}` : ""} - ${subject} ${level} Paper ${paper} - ${part}`;
}

const PART_LABEL: Record<string, string> = {
  "question paper": "Question paper",
  markscheme: "Mark scheme",
  "mark scheme": "Mark scheme",
  "pre released statement": "Pre-released statement",
  "case study": "Case study",
  insert: "Insert",
};

/** "IB Economics · May 2024 · TZ1 · Paper 2 (HL and SL) · Question paper", "IGCSE Economics (0455) · June 2023 · Paper 1 (variant 1) · Question paper". */
function paperTitleFor(course: FolderCourse, name: string, info: ReturnType<typeof paperInfo>): string | null {
  const s = name.toLowerCase().replace(/[-_\s]+/g, " ").trim();
  const m = s.match(/^(\d{4}) (feb mar|may june|oct nov|may|june|nov|november)(?: (tz\d))?(?: (\d{4}) (\d)(\d))? (.+?) paper (\d) (question paper|markscheme|mark scheme|pre released statement|case study|insert)$/);
  if (!m) return null;
  const [, , , tz, code, , variant, words, paperNo, part] = m;
  const lvl = /\bhl and sl\b|\bhlsl\b/.test(words) ? "HL and SL" : /\bhl\b/.test(words) ? "HL" : /\bsl\b/.test(words) ? "SL" : null;
  const courseTitle = FOLDER_COURSES[course].title + (code ? ` (${code})` : "");
  return [courseTitle, info.session, tz?.toUpperCase(), `Paper ${paperNo}${variant ? ` (variant ${variant})` : ""}${lvl ? ` (${lvl})` : ""}`, PART_LABEL[part]]
    .filter(Boolean)
    .join(" · ");
}

function categoryOf(stem: string, dirs: string[], kind: string | null): FolderCategory {
  const n = stem.toLowerCase().replace(/[_]+/g, " ");
  const d = dirs.join(" ").toLowerCase();
  if (kind === "mark_scheme") return "answers";
  if (kind) return "exam_practice";
  if (/pre.?released|case study\b(?! notes)/.test(n) && !/notes|guide/.test(n)) return "exam_practice";
  if (/mark ?scheme|(?:\b|\d)ms\b|answer|solution|model answer|\bmarks$/.test(n)) return "answers";
  if (/syllabus|subject guide|specimen|guide\b/.test(n) || /syllabus|specimen papers and guides/.test(d)) return /specimen/.test(n) ? "exam_practice" : "study_guide";
  if (/pre.?released|case study|paper|mock|exam|past paper|\btest\b|\bqp\b|predicted/.test(n) || /\bpaper \d|past papers|school tests|case study notes/.test(d)) return "exam_practice";
  if (/work ?sheet|workbook|activity|exercise|practice|question|qns|mcq|task|quiz|starter|template/.test(n) || /practice|work sheets|worksheets|topic practice|question collections|topic wise/.test(d)) return "workbook";
  if (/text books/.test(d) && !/bm material/.test(d) && !/ppt|presentation|bm\d{3}|notes?|material/.test(n)) return "textbook";
  if (/notes?|summary|chapter|ppt|presentation|study guide|revision|key terms|glossary|toolkit|lesson|introduction|unit|theory|theories/.test(n) || /chapter summary|ppt|tool summary|diagrams/.test(d)) return "revision";
  // Everything else in a subject folder is teaching notes and slides.
  return "revision";
}

function unitOf(course: FolderCourse, stem: string, dirs: string[]): number | null {
  if (course === "ib-business-management") {
    for (const d of dirs) for (const [re, u] of BM_UNITS) if (re.test(d)) return u;
    const m = stem.match(/^(?:chapter\s*)?([1-5])\.\d/i) ?? stem.match(/\bunit[\s_]*([1-5])\b/i);
    if (m && dirs.some((d) => /bm material/i.test(d))) return Number(m[1]);
    return null;
  }
  if (course === "ib-economics" && dirs.some((d) => /^gdp$/i.test(d))) return 3;
  return null;
}

/** "IBDP_Economics_Paper2_Green_Technology (1)" → "IBDP Economics Paper2 Green Technology". */
function tidy(stem: string): string {
  const t = stem
    .replace(/[_+]+/g, " ")
    .replace(/\s*\(\d+\)\s*$/, "")
    .replace(/(\d)(?=[a-z]{3,})/gi, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
