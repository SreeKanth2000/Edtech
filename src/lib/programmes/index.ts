import "server-only";

import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { BOARDS, OFFERINGS, PROGRAMMES, SUBJECTS, type ExamBoard, type Level, type Offering, type Programme, type Subject } from "./seed";

export type { ExamBoard, Level, Offering, Paper, Programme, Subject } from "./seed";

export type Catalogue = {
  programmes: Programme[];
  boards: ExamBoard[];
  subjects: Subject[];
  offerings: Offering[];
  /** "database" normally; "seed" while the programmes migration is not applied yet. */
  source: "database" | "seed";
};

/** For the Courses menu: each programme with its subjects and their board/code chips. */
export type MenuProgramme = Programme & {
  subjects: {
    id: string;
    name: string;
    href: string;
    /** One per board: its short name, syllabus code(s) and levels (SL/HL, AS/A Level…). */
    chips: { board: string; code: string | null; levels: string[] }[];
  }[];
};

const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

/**
 * The public catalogue from D1. The same for everyone, so pages using it stay
 * cacheable; deduped per request with React cache. Falls back to the bundled
 * seed when there's no database (static generation at build time).
 */
export const getCatalogue = cache(async (): Promise<Catalogue> => {
  try {
    const db = getDb();
    const [programmes, boards, subjects, offerings] = await Promise.all([
      db.select().from(t.programmes).where(eq(t.programmes.active, true)),
      db.select().from(t.boards),
      db.select().from(t.subjects),
      db.select().from(t.offerings).where(eq(t.offerings.active, true)),
    ]);
    if (!programmes.length || !offerings.length) throw new Error("empty catalogue");
    return {
      source: "database",
      programmes: programmes.map((r) => ({ id: r.id, name: r.name, helper: r.helper, ageRange: r.ageRange, accent: r.accent, position: r.position })).sort(byPos),
      boards: boards.map((r) => ({ id: r.id, name: r.name, shortName: r.shortName, position: r.position })).sort(byPos),
      subjects: subjects.map((r) => ({ id: r.id, name: r.name, position: r.position })).sort(byPos),
      offerings: offerings
        .map((r) => ({
          id: r.id,
          programmeId: r.programmeId,
          boardId: r.boardId,
          subjectId: r.subjectId,
          code: r.code,
          levels: r.levels as Level[],
          grading: r.grading,
          examSessions: r.examSessions,
          syllabusYears: r.syllabusYears,
          notes: r.notes,
          qualificationId: r.qualificationId,
          topics: r.topics,
          includes: r.includes,
          addOn: r.addOn as Offering["addOn"],
          position: r.position,
        }))
        .sort(byPos),
    };
  } catch {
    return {
      source: "seed",
      programmes: [...PROGRAMMES].sort(byPos),
      boards: [...BOARDS].sort(byPos),
      subjects: [...SUBJECTS].sort(byPos),
      offerings: [...OFFERINGS].sort(byPos),
    };
  }
});

export const subjectHref = (programmeId: string, subjectId: string) => `/courses/${programmeId}/${subjectId}`;

export async function getMenu(): Promise<MenuProgramme[]> {
  const cat = await getCatalogue();
  const board = new Map(cat.boards.map((b) => [b.id, b]));
  const subject = new Map(cat.subjects.map((s) => [s.id, s]));
  return cat.programmes
    .map((p) => {
      const offers = cat.offerings.filter((o) => o.programmeId === p.id);
      const ids = [...new Set(offers.map((o) => o.subjectId))].sort((a, b) => (subject.get(a)?.position ?? 0) - (subject.get(b)?.position ?? 0));
      return {
        ...p,
        subjects: ids.map((sid) => ({
          id: sid,
          name: subject.get(sid)?.name ?? sid,
          href: subjectHref(p.id, sid),
          chips: offers
            .filter((o) => o.subjectId === sid)
            .map((o) => ({
              board: board.get(o.boardId)?.shortName ?? o.boardId,
              // Edexcel IAL shows both level codes (XEC11/YEC11).
              code: o.levels.filter((l) => l.code).length > 1 && new Set(o.levels.map((l) => l.code)).size > 1 ? o.levels.map((l) => l.code).join("/") : o.code,
              levels: o.levels.map((l) => l.label),
            })),
        })),
      };
    })
    .filter((p) => p.subjects.length > 0);
}

/** Everything a subject page needs, or null for an unknown programme/subject. */
export async function getSubjectPage(programmeId: string, subjectId: string) {
  const cat = await getCatalogue();
  const programme = cat.programmes.find((p) => p.id === programmeId);
  const subject = cat.subjects.find((s) => s.id === subjectId);
  const offerings = cat.offerings.filter((o) => o.programmeId === programmeId && o.subjectId === subjectId);
  if (!programme || !subject || offerings.length === 0) return null;
  const boards = offerings.map((o) => cat.boards.find((b) => b.id === o.boardId)!).filter(Boolean);
  // Related: other subjects in this programme, then this subject in other programmes.
  const name = (id: string) => cat.subjects.find((s) => s.id === id)?.name ?? id;
  const seen = new Set<string>();
  const related = [
    ...cat.offerings.filter((o) => o.programmeId === programmeId && o.subjectId !== subjectId),
    ...cat.offerings.filter((o) => o.programmeId !== programmeId && o.subjectId === subjectId),
  ]
    .filter((o) => {
      const k = `${o.programmeId}/${o.subjectId}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 4)
    .map((o) => {
      const p = cat.programmes.find((x) => x.id === o.programmeId)!;
      return { href: subjectHref(o.programmeId, o.subjectId), programme: p.name, accent: p.accent, subject: name(o.subjectId) };
    });
  return { programme, subject, offerings, boards, related, source: cat.source };
}

/** Every programme/subject pair, for static generation. */
export async function allSubjectPaths() {
  const cat = await getCatalogue();
  return [...new Set(cat.offerings.map((o) => `${o.programmeId}/${o.subjectId}`))].map((k) => {
    const [programme, subject] = k.split("/");
    return { programme, subject };
  });
}
