import "server-only";
import { serverEnv } from "@/lib/env";
import { brand } from "@/config/brand";
import { enqueue } from "@/lib/jobs/queue";

type Email = { to: string; subject: string; text: string };

/**
 * Queues a transactional email; the request doesn't wait for the email
 * provider. `key` makes retries safe: the provider sends each key once.
 */
export async function sendEmail(msg: Email & { key?: string }) {
  await enqueue({ type: "email", ...msg, key: msg.key ?? crypto.randomUUID() });
}

/**
 * Sends through Resend (works from Workers with fetch). Without
 * RESEND_API_KEY in development the message is printed to the server console
 * instead, so sign-up and reset can be tested end to end.
 */
export async function deliverEmail(msg: Email & { key: string }) {
  const key = serverEnv.resendApiKey();
  if (!key) {
    if (process.env.NODE_ENV === "production") throw new Error("Email is not configured: set RESEND_API_KEY and EMAIL_FROM.");
    console.info(`[dev email] to ${msg.to}: ${msg.subject}\n${msg.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": msg.key },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || `${brand.name} <no-reply@highachivers.com>`,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
    }),
  });
  // 4xx other than rate limiting won't succeed on retry: log and drop instead of retrying forever.
  if (res.status === 429 || res.status >= 500) throw new Error(`Resend responded ${res.status}`);
  if (!res.ok) console.error(`Resend rejected an email (${res.status}): ${(await res.text()).slice(0, 200)}`);
}
