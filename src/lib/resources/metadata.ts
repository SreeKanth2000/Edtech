/**
 * The R2 metadata stored on a course resource's original file and on each of
 * its page files (which Cloudflare AI Search indexes): ids and library tags.
 * Values must be plain ASCII, so free text is URI-encoded.
 */
export type TaggedResource = {
  id: string;
  courseId: string;
  scope: string;
  programmeId: string | null;
  boardId: string | null;
  subjectId: string | null;
  level: string | null;
  unit: string | null;
};

export function resourceMetadata(r: TaggedResource, page?: number): Record<string, string> {
  const m: Record<string, string> = { course_id: r.courseId, resource_id: r.id, scope: r.scope };
  if (page !== undefined) m.page = String(page);
  if (r.programmeId) m.programme = r.programmeId;
  if (r.boardId) m.board = r.boardId;
  if (r.subjectId) m.subject = r.subjectId;
  if (r.level) m.level = r.level;
  if (r.unit) m.unit = encodeURIComponent(r.unit).slice(0, 500);
  return m;
}

/**
 * Library tags read from an imported file name, which starts
 * "<programme>-<subject>[-<level>]_", e.g. "ib-economics-hl_Paper-3-guide.pdf".
 * The caller checks the ids against the catalogue. Null when the name has no tag prefix.
 */
export function tagsFromFileName(fileName: string): { programmeId: string; subjectId: string; level: string | null } | null {
  const m = fileName.match(/^(igcse|o-level|a-level|ib|ap)-([a-z]+(?:-[a-z]+)*?)(?:-(sl|hl|as|ias|full))?_/);
  return m ? { programmeId: m[1], subjectId: m[2], level: m[3] ?? null } : null;
}
