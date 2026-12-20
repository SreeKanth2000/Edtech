import "server-only";

import { cache } from "react";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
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
  subjects: { id: string; name: string; href: string; chips: { board: string; code: string | null }[] }[];
};

const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

/**
 * The public catalogue, read server-side with the anon key and no cookies
 * (it's the same for everyone, so pages using it stay cacheable). Deduped per
 * request with React cache. Falls back to the bundled seed if the tables are
 * missing, so the menu works before the migration has been run.
 */
export const getCatalogue = cache(async (): Promise<Catalogue> => {
  try {
    const db = createSupabaseClient(publicEnv.supabaseUrl(), publicEnv.supabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const [p, b, s, o] = await Promise.all([
      db.from("programmes").select("id, name, helper, age_range, accent, position").eq("active", true),
      db.from("boards").select("id, name, short_name, position"),
      db.from("subjects").select("id, name, position"),
      db
        .from("offerings")
        .select("id, programme_id, board_id, subject_id, code, levels, grading, exam_sessions, syllabus_years, notes, qualification_id, topics, includes, add_on, position")
        .eq("active", true),
    ]);
    if (p.error || b.error || s.error || o.error || !p.data?.length || !o.data?.length) throw p.error ?? o.error ?? new Error("empty");
    return {
      source: "database",
      programmes: p.data.map((r) => ({ id: r.id, name: r.name, helper: r.helper, ageRange: r.age_range, accent: r.accent, position: r.position })).sort(byPos),
      boards: b.data.map((r) => ({ id: r.id, name: r.name, shortName: r.short_name, position: r.position })).sort(byPos),
      subjects: s.data.map((r) => ({ id: r.id, name: r.name, position: r.position })).sort(byPos),
      offerings: o.data
        .map((r) => ({
          id: r.id,
          programmeId: r.programme_id,
          boardId: r.board_id,
          subjectId: r.subject_id,
          code: r.code,
          levels: (r.levels ?? []) as Level[],
          grading: r.grading,
          examSessions: r.exam_sessions ?? [],
          syllabusYears: r.syllabus_years,
          notes: r.notes,
          qualificationId: r.qualification_id,
          topics: r.topics as string[] | null,
          includes: r.includes ?? [],
          addOn: r.add_on as Offering["addOn"],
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
