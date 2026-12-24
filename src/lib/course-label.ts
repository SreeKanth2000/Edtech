import type { Catalogue } from "@/lib/programmes";

/*
 * A course's place in the catalogue, in words: "IB Diploma · Economics · HL",
 * "IGCSE · Cambridge Economics (0455)". Used wherever a course is shown so
 * nobody sees a raw id or code on its own.
 */
export type CourseRef = { offeringId: string | null; level: string | null; subject?: string | null };

export function courseContext(cat: Pick<Catalogue, "programmes" | "boards" | "subjects" | "offerings">, c: CourseRef): string {
  const o = c.offeringId ? cat.offerings.find((x) => x.id === c.offeringId) : undefined;
  if (!o) {
    const s = c.subject?.trim() ?? "";
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const programme = cat.programmes.find((p) => p.id === o.programmeId)?.name ?? "";
  const board = cat.boards.find((b) => b.id === o.boardId)?.shortName ?? "";
  const subject = cat.subjects.find((s) => s.id === o.subjectId)?.name ?? "";
  const boards = new Set(cat.offerings.filter((x) => x.programmeId === o.programmeId).map((x) => x.boardId));
  const level = o.levels.length > 1 ? o.levels.find((l) => l.key === c.level) : undefined;
  const code = level?.code ?? o.code;
  const name = [boards.size > 1 ? board : null, subject].filter(Boolean).join(" ") + (code ? ` (${code})` : "");
  return [programme, name, level?.label].filter(Boolean).join(" · ");
}
