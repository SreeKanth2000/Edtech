import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Job } from "./types";

type JobQueue = { send: (job: Job) => Promise<unknown>; sendBatch: (jobs: { body: Job }[]) => Promise<unknown> };

function queue(): JobQueue | null {
  try {
    return ((getCloudflareContext().env as unknown as { JOBS?: JobQueue }).JOBS) ?? null;
  } catch {
    return null; // `next dev`: no Workers context
  }
}

/**
 * Hands work to Cloudflare Queues so the request that caused it returns at
 * once; the queue retries failures with backoff. Without a queue (local
 * development, or before the queue exists) the job runs right away instead.
 */
export async function enqueue(...jobs: Job[]) {
  if (jobs.length === 0) return;
  const q = queue();
  if (q) {
    await q.sendBatch(jobs.map((body) => ({ body })));
    return;
  }
  const { runJob } = await import("./run");
  for (const job of jobs) await runJob(job);
}
