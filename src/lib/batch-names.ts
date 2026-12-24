/*
 * Batch names are built from the course they belong to, never typed:
 * "<Programme> [<Board>] <Subject> [<Level>] – Batch <n>", for example
 * "IB Economics HL – Batch 1" or "IGCSE Cambridge Economics – Batch 2".
 *
 * - The programme reads as its board's short name when the programme has one
 *   board that already names it ("IB Diploma" → "IB"); otherwise its name.
 * - The board is named only when the programme is offered by several boards.
 * - The level is named only when the subject has more than one level and the
 *   course picks one.
 * - A course with no subject page link uses its title.
 *
 * Migration 0011 holds the same rule in SQL for renaming existing batches;
 * tests/batch-names.test.ts keeps the two in step.
 */

export type BatchNameInput = {
  title: string;
  level: string | null;
  offering: {
    programmeName: string;
    boardShortName: string;
    subjectName: string;
    levels: { key: string; label: string }[];
    /** Short names of every board offering this programme. */
    programmeBoards: string[];
  } | null;
};

/** "IB Economics HL": the course part of a batch name. */
export function batchBase({ title, level, offering }: BatchNameInput): string {
  if (!offering) return title.trim() || "Course";
  const boards = [...new Set(offering.programmeBoards)];
  const single = boards.length <= 1;
  const programme =
    single && offering.programmeName.startsWith(offering.boardShortName) ? offering.boardShortName : offering.programmeName;
  const parts = [programme];
  if (!single) parts.push(offering.boardShortName);
  parts.push(offering.subjectName);
  if (offering.levels.length > 1 && level) {
    const label = offering.levels.find((l) => l.key === level)?.label;
    if (label) parts.push(label);
  }
  return parts.join(" ");
}

export function batchName(base: string, number: number) {
  return `${base} – Batch ${number}`;
}
