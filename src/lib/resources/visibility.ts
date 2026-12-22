import { sql, type SQL } from "drizzle-orm";

/*
 * Which course resources can be used in a course. One rule, as SQL, shared by
 * search, the AI assistant, lists and permissions:
 *
 *   library file → its own course, and (when tagged with a subject) every
 *                  course of that subject whose programme, board and level
 *                  match the file's tags (an empty tag matches anything)
 *   private file → its own course, for its uploader (and admins)
 *
 * A teacher reaches a course's files only through teaching that course, so
 * assigning or removing a teacher grants or removes the matching library
 * books automatically.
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

/** SQL condition: library row `alias` reaches at least one course teacher `teacherId` teaches. */
export function libraryReachesTeacher(alias: string, teacherId: string): SQL {
  const r = sql.raw(alias);
  return sql`(
    ${r}.scope = 'library' and exists (
      select 1 from course_teachers vt
      join courses vc on vc.id = vt.course_id
      left join offerings vo on vo.id = vc.offering_id
      where vt.teacher_id = ${teacherId}
        and (vt.course_id = ${r}.course_id or (vo.id is not null and ${tagMatch(r, sql.raw("vc"), sql.raw("vo"))}))
    )
  )`;
}
