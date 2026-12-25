import { and, eq, sql } from "drizzle-orm";
import { t, type Db } from "@/db";
import { importFile } from "./import";

/** Files read per job: each is light text work, but keep well inside a Worker's time. */
export const FILES_PER_STEP = 2;

/**
 * Reads the next few files of an "Update question bank" run and records the
 * counts. Returns the files still to read, or null when this step was already
 * done (a queue can deliver a message twice; going on would split the run in two).
 * A file that fails is skipped and noted, so one bad scan doesn't stop the run.
 */
export async function runBankStep(db: Db, importId: string, ids: string[]): Promise<string[] | null> {
  const step = ids.slice(0, FILES_PER_STEP);
  const rest = ids.slice(FILES_PER_STEP);
  const run = await db.select({ files: t.bankImports.files, filesDone: t.bankImports.filesDone }).from(t.bankImports).where(eq(t.bankImports.id, importId)).get();
  if (!run) return null;
  // filesDone is the run's cursor: this step starts where the last one ended, or it has run already.
  const before = run.files - ids.length;
  if (run.filesDone !== before) return null;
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
  const claimed = await db
    .update(t.bankImports)
    .set({
      filesDone: run.files - rest.length,
      questions: sql`${t.bankImports.questions} + ${questions}`,
      answers: sql`${t.bankImports.answers} + ${answers}`,
      ...(failed.length ? { message: sql`coalesce(${t.bankImports.message} || char(10), '') || ${failed.join("\n")}` } : {}),
      ...(rest.length ? {} : { status: "done" as const, finishedAt: new Date() }),
    })
    .where(and(eq(t.bankImports.id, importId), eq(t.bankImports.filesDone, before)))
    .returning({ id: t.bankImports.id });
  return claimed.length ? rest : null;
}
