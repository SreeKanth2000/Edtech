import { eq, sql } from "drizzle-orm";
import { t, type Db } from "@/db";
import { importFile } from "./import";

/** Files read per job: each is light text work, but keep well inside a Worker's time. */
export const FILES_PER_STEP = 3;

/**
 * Reads the next few files of an "Update question bank" run and records the
 * counts. Returns the files still to read. A file that fails is skipped and
 * noted, so one bad scan doesn't stop the run.
 */
export async function runBankStep(db: Db, importId: string, ids: string[]): Promise<string[]> {
  const step = ids.slice(0, FILES_PER_STEP);
  const rest = ids.slice(FILES_PER_STEP);
  await db.update(t.bankImports).set({ status: "running" }).where(eq(t.bankImports.id, importId));
  let questions = 0;
  let answers = 0;
  const failed: string[] = [];
  for (const id of step) {
    try {
      const r = await importFile(db, id);
      questions += r.questions;
      answers += r.answers + r.suggested;
    } catch (err) {
      failed.push(`${id}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200));
    }
  }
  await db
    .update(t.bankImports)
    .set({
      filesDone: sql`${t.bankImports.filesDone} + ${step.length}`,
      questions: sql`${t.bankImports.questions} + ${questions}`,
      answers: sql`${t.bankImports.answers} + ${answers}`,
      ...(failed.length ? { message: sql`coalesce(${t.bankImports.message} || char(10), '') || ${failed.join("\n")}` } : {}),
      ...(rest.length ? {} : { status: "done" as const, finishedAt: new Date() }),
    })
    .where(eq(t.bankImports.id, importId));
  return rest;
}
