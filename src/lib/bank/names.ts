import type { PaperKind } from "@/db/schema";

/*
 * What a past-paper file is, from its name. Board naming is predictable:
 *
 *   Cambridge  0455_s23_qp_12.pdf   (code, series+year, qp/ms, paper+variant)
 *   Edexcel    4EC1_01_que_20230601.pdf, 4EC1_01_msc_20230824.pdf
 *   Others     "IGCSE Economics Paper 1 June 2023 Mark Scheme.pdf",
 *              "Inflation topic MCQs.pdf", "Economics paper 1 HL markscheme.pdf"
 *
 * The same paperKey on a question paper and a mark scheme pairs them.
 */

export type PaperInfo = {
  kind: PaperKind | null;
  /** Syllabus code: "0455", "4EC1", "9708". */
  code: string | null;
  /** "June 2023". */
  session: string | null;
  /** "Paper 1". */
  paper: string | null;
  /** "sl" / "hl" when the name says so. */
  level: string | null;
  /** Pairs a question paper with its mark scheme. */
  paperKey: string | null;
};

const SERIES: Record<string, string> = { m: "March", s: "June", w: "November" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function paperInfo(fileName: string): PaperInfo {
  const name = fileName.replace(/\.[a-z0-9]+$/i, "");
  const lower = name.toLowerCase();
  const level = /\bhl\b/i.test(name) ? "hl" : /\bsl\b/i.test(name) ? "sl" : null;

  // Cambridge: 0455_s23_qp_12
  const cie = name.match(/\b(\d{4})_([msw])(\d{2})_(qp|ms)_(\d)(\d)?\b/i);
  if (cie) {
    const [, code, series, yy, type, paper, variant] = cie;
    const kind: PaperKind = type.toLowerCase() === "ms" ? "mark_scheme" : "question_paper";
    return {
      kind,
      code,
      session: `${SERIES[series.toLowerCase()]} 20${yy}`,
      paper: `Paper ${paper}`,
      level,
      paperKey: `${code}_${series.toLowerCase()}${yy}_${paper}${variant ?? ""}`,
    };
  }

  // Edexcel: 4EC1_01_que_20230601 / 4EC1_01_msc_20230824 / WEC11_01_que_...
  const edx = name.match(/\b([0-9A-Z]{4,5})_(\d{1,2}[A-Z]?)_(que|msc|rms|pef)_(\d{4})(\d{2})(\d{2})\b/i);
  if (edx) {
    const [, code, paper, type, year, month] = edx;
    const t = type.toLowerCase();
    if (t === "pef") return { kind: null, code, session: null, paper: null, level, paperKey: null };
    const kind: PaperKind = t === "que" ? "question_paper" : "mark_scheme";
    // Mark schemes come out months after the exam: key on the year and paper only.
    return {
      kind,
      code: code.toUpperCase(),
      session: t === "que" ? `${MONTHS[Number(month) - 1] ?? ""} ${year}`.trim() : null,
      paper: `Paper ${Number(paper.replace(/\D/g, "")) || paper}`,
      level,
      paperKey: `${code.toUpperCase()}_${paper}_${year}`,
    };
  }

  // Anything else: read the words.
  const isMs = /mark\s*scheme|markscheme|\bms\b|answer\s*key|answers?\b/i.test(name);
  const isMcq = /\bmcqs?\b|multiple[\s-]*choice/i.test(name);
  const isTopic = /\btopic|topical|chapter|unit\b/i.test(name);
  const kind: PaperKind | null = isMcq && isTopic ? "topic_mcq" : isMs ? "mark_scheme" : isMcq ? "mcq_paper" : /\bpaper\b|\bqp\b|question\s*paper|past\s*paper/i.test(name) ? "question_paper" : null;
  const paperNo = lower.match(/\bpaper[\s_-]*(\d)\b/)?.[1] ?? null;
  const year = name.match(/\b(20\d{2})\b/)?.[1] ?? null;
  const month = MONTHS.find((m) => new RegExp(`\\b${m}|\\b${m.slice(0, 3)}\\b`, "i").test(name)) ?? (/\bmay\b/i.test(name) ? "May" : null);
  // A 4-digit syllabus code that isn't a year (0455, 9708).
  const code = name.match(/\b(?!19|20)(\d{4})\b/)?.[1] ?? null;
  const session = year ? `${month ?? ""} ${year}`.trim() : null;
  const paperKey = kind && kind !== "topic_mcq" && paperNo && year ? [code ?? "", `p${paperNo}`, year, month ?? "", level ?? ""].filter(Boolean).join("_").toLowerCase() : null;
  return { kind, code, session, paper: paperNo ? `Paper ${paperNo}` : null, level, paperKey };
}

/** A clear title for a past-paper file: "Cambridge 0455 · June 2023 · Paper 1 (variant 2) · Mark scheme". */
export function paperTitle(info: PaperInfo, fallback: string): string {
  const kindLabel = info.kind ? PAPER_KIND_LABEL[info.kind] : null;
  const parts = [info.code, info.session, info.paper, info.level?.toUpperCase(), kindLabel].filter(Boolean);
  return parts.length >= 3 ? parts.join(" · ") : fallback;
}

export const PAPER_KIND_LABEL: Record<PaperKind, string> = {
  question_paper: "Question paper",
  mark_scheme: "Mark scheme",
  mcq_paper: "MCQ paper",
  topic_mcq: "Topic-wise MCQs",
};
