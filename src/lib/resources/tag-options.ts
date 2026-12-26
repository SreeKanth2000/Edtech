import type { Catalogue } from "@/lib/programmes";

/** What the library tag editor and filters offer, built from the course catalogue (plain data for client components). */
export type TagOptions = {
  programmes: { id: string; name: string }[];
  boards: { id: string; name: string }[];
  subjects: { id: string; name: string }[];
  /** Each programme + board + subject the catalogue offers, with its levels and syllabus units. */
  offerings: { programmeId: string; boardId: string; subjectId: string; levels: { key: string; label: string }[]; topics: string[] }[];
  /** For the admin editor: every course's chapters and lessons, and the book titles already in use. */
  chapters?: { id: string; courseId: string; title: string }[];
  lessons?: { id: string; chapterId: string; title: string }[];
  books?: string[];
};

export function tagOptions(c: Catalogue): TagOptions {
  return {
    programmes: c.programmes.map((p) => ({ id: p.id, name: p.name })),
    boards: c.boards.map((b) => ({ id: b.id, name: b.shortName })),
    subjects: c.subjects.map((s) => ({ id: s.id, name: s.name })),
    offerings: c.offerings.map((o) => ({
      programmeId: o.programmeId,
      boardId: o.boardId,
      subjectId: o.subjectId,
      levels: o.levels.map((l) => ({ key: l.key, label: l.label })),
      topics: o.topics ?? [],
    })),
  };
}

/** "sl" → "SL", "full" → "Full". */
export const levelLabel = (key: string) => (key.length <= 3 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1));

/** e.g. "IB Diploma · IB · Economics", from the ids a library file is tagged with. */
export function tagSummary(o: TagOptions, r: { programmeId: string | null; boardId: string | null; subjectId: string | null }) {
  const name = (list: { id: string; name: string }[], id: string | null) => (id ? (list.find((x) => x.id === id)?.name ?? id) : null);
  return [name(o.programmes, r.programmeId), name(o.boards, r.boardId), name(o.subjects, r.subjectId)].filter(Boolean).join(" · ");
}
