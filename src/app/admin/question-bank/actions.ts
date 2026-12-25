"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getDb, t } from "@/db";
import { PAPER_KINDS, type PaperKind } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { pendingFiles } from "@/lib/bank/import";
import { enqueue } from "@/lib/jobs/queue";

type Result = { ok: true; message: string } | { ok: false; error: string };

/**
 * "Update question bank": reads every past paper, mark scheme and MCQ file
 * that is new or changed since it was last read (all of them with `all`).
 * The reading runs in the background a few files at a time.
 */
export async function updateQuestionBank(all: boolean): Promise<Result> {
  try {
    const admin = await requireRole("admin");
    const db = getDb();
    const ids = await pendingFiles(db, all);
    if (ids.length === 0) return { ok: true, message: "Nothing new to read. Every paper in the library is already in the bank." };
    const run = await db.insert(t.bankImports).values({ requestedBy: admin.id, files: ids.length }).returning({ id: t.bankImports.id }).get();
    await enqueue({ type: "bank.update", importId: run.id, ids });
    revalidatePath("/admin/question-bank");
    return { ok: true, message: `Reading ${ids.length} file${ids.length === 1 ? "" : "s"}. This page shows the progress.` };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Couldn't start the update. Please try again." };
  }
}

/** Says what kind of paper a file is, when its name doesn't (or clears it). It is read again on the next update. */
export async function setPaperKind(resourceId: string, kind: PaperKind | ""): Promise<Result> {
  try {
    await requireRole("admin");
    if (kind && !PAPER_KINDS.includes(kind)) return { ok: false, error: "Unknown paper type." };
    await getDb()
      .update(t.courseResources)
      .set({ paperKind: kind || null, bankedAt: null })
      .where(eq(t.courseResources.id, resourceId));
    revalidatePath("/admin/question-bank");
    return { ok: true, message: "Saved. Click Update question bank to read it." };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}
