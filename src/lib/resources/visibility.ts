import { sql, type SQL } from "drizzle-orm";

/*
 * Which course resources the AI may use in a course. One rule, as SQL, shared
 * by search and the AI assistant:
 *
 *   library file → its own course, and (when tagged with a subject) every
 *                  course of that subject whose programme, board and level
 *                  match the file's tags (an empty tag matches anything)
 *   private file → its own course, for its uploader (and admins)
 *
 * Teachers never open, list or download library files themselves: the AI
 * reads them on the teacher's behalf, only for a course the teacher teaches,
 * so assigning or removing a teacher grants or removes that use automatically.
 * What a teacher sees and manages is ownFilesInCourse: the files they uploaded.
 */

/** Who is looking: a teacher (their own private files), an admin (every private file), or nobody (library only). */
export type Viewer = { id: string; admin: boolean } | null;

/** Tagged library file `r` matches the course with offering `o` and course row `c`. */
const tagMatch = (r: SQL, c: SQL, o: SQL) => sql`(
  ${r}.subject_id is not null and ${r}.subject_id = ${o}.subject_id
  and (${r}.programme_id is null or ${r}.programme_id = ${o}.programme_id)
  and (${r}.board_id is null or ${r}.board_id = ${o}.board_id)
  and (${r}.level is null or ${c}.level is null or ${r}.level = ${c}.level)
)`;

/**
 * SQL condition: the resource row `alias` (e.g. "r", or "course_resources"
 * in query-builder queries) can be used in course `courseId` by `viewer`.
 */
export function visibleInCourse(alias: string, courseId: string, viewer: Viewer): SQL {
  const r = sql.raw(alias);
  const own = viewer?.admin ? sql`1` : viewer ? sql`${r}.uploaded_by = ${viewer.id}` : sql`0`;
  return sql`(
    (${r}.scope = 'private' and ${r}.course_id = ${courseId} and ${own})
    or (${r}.scope = 'library' and (
      ${r}.course_id = ${courseId}
      or exists (
        select 1 from courses vc join offerings vo on vo.id = vc.offering_id
        where vc.id = ${courseId} and ${tagMatch(r, sql.raw("vc"), sql.raw("vo"))}
      )
    ))
  )`;
}

/** SQL condition: row `alias` is a file teacher `teacherId` uploaded to course `courseId` (what a teacher sees and manages). */
export function ownFilesInCourse(alias: string, courseId: string, teacherId: string): SQL {
  const r = sql.raw(alias);
  return sql`(${r}.scope = 'private' and ${r}.course_id = ${courseId} and ${r}.uploaded_by = ${teacherId})`;
}
