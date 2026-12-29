/** Background work, run by the queue consumer (cloudflare/worker.ts) or the hourly cron. */
export type Job =
  | { type: "email"; to: string; subject: string; text: string; key: string }
  | { type: "payment.webhook"; eventId: string }
  | { type: "maintenance.hourly" }
  /** Rewrite a course resource's R2 metadata after its library tags change, a batch of pages at a time. */
  | { type: "resource.retag"; resourceId: string; fromPage: number }
  /** "Update question bank": read the next few files into the bank, then hand on the rest. */
  | { type: "bank.update"; importId: string; ids: string[] }
  /** The AI's first answer to a student's doubt, from the course's Library resources. */
  | { type: "doubt.ai"; doubtId: string; fresh?: boolean };
