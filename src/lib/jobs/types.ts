/** Background work, run by the queue consumer (cloudflare/worker.ts) or the hourly cron. */
export type Job =
  | { type: "email"; to: string; subject: string; text: string; key: string }
  | { type: "payment.webhook"; eventId: string }
  | { type: "maintenance.hourly" };
