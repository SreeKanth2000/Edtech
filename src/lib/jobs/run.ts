import "server-only";
import { and, isNotNull, lt } from "drizzle-orm";
import { getDb, t } from "@/db";
import { deliverEmail } from "@/lib/email";
import { processRazorpayEvent } from "@/lib/payments/razorpay";
import type { Job } from "./types";
import { retagResource } from "@/lib/resources/retag";
import { runBankStep } from "@/lib/bank/run";
import { answerDoubt } from "@/lib/doubts-ai";
import { releaseDueResults } from "@/lib/data/assessments";
import { expireStuckDoubtAi } from "@/lib/data/doubts";
import { enqueue } from "./queue";

/** Runs one job. Throwing makes the queue retry it (with backoff, then the dead-letter queue). */
export async function runJob(job: Job): Promise<void> {
  switch (job.type) {
    case "email":
      await deliverEmail(job);
      return;
    case "payment.webhook":
      await processRazorpayEvent(getDb(), job.eventId);
      return;
    case "maintenance.hourly": {
      const db = getDb();
      const now = new Date();
      const ninetyDaysAgo = new Date(now.getTime() - 90 * 86_400_000);
      await db.batch([
        db.delete(t.session).where(lt(t.session.expiresAt, now)),
        db.delete(t.verification).where(lt(t.verification.expiresAt, now)),
        db.delete(t.webhookEvents).where(and(isNotNull(t.webhookEvents.processedAt), lt(t.webhookEvents.receivedAt, ninetyDaysAgo))),
      ]);
      // Quizzes that have closed: confirmed marks reach students.
      await releaseDueResults(db, now);
      // Doubts whose AI answer never finished: they wait for the teacher.
      await expireStuckDoubtAi(db, now);
      return;
    }
    case "resource.retag": {
      const next = await retagResource(getDb(), job.resourceId, job.fromPage);
      if (next !== null) await enqueue({ type: "resource.retag", resourceId: job.resourceId, fromPage: next });
      return;
    }
    case "bank.update": {
      const rest = await runBankStep(getDb(), job.importId, job.ids);
      if (rest?.length) await enqueue({ type: "bank.update", importId: job.importId, ids: rest });
      return;
    }
    case "doubt.ai":
      await answerDoubt(getDb(), job.doubtId, { fresh: job.fresh });
      return;
    default: {
      const unknown: never = job;
      throw new Error(`Unknown job ${JSON.stringify(unknown)}`);
    }
  }
}
