import { runJob } from "@/lib/jobs/run";
import type { Job } from "@/lib/jobs/types";

/**
 * Where the worker's queue consumer and cron hand jobs to the app
 * (cloudflare/worker.ts). Never reachable from outside: the worker answers
 * 404 for /api/internal/* from the internet, and this route also requires a
 * token that exists only inside the running worker.
 */
export async function POST(req: Request) {
  const token = (globalThis as { __HA_INTERNAL_TOKEN?: string }).__HA_INTERNAL_TOKEN;
  if (!token || req.headers.get("x-ha-internal") !== token) return new Response(null, { status: 404 });

  const { jobs } = (await req.json()) as { jobs: Job[] };
  const results: ("ok" | "retry")[] = [];
  for (const job of jobs) {
    try {
      await runJob(job);
      results.push("ok");
    } catch (err) {
      console.error(`Job ${job.type} failed`, err);
      results.push("retry");
    }
  }
  return Response.json({ results });
}
