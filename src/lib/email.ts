import "server-only";
import { serverEnv } from "@/lib/env";
import { brand } from "@/config/brand";

/**
 * Sends a transactional email through Resend (works from Workers with fetch).
 * Without RESEND_API_KEY in development the message is printed to the server
 * console instead, so sign-up and reset can be tested end to end.
 */
export async function sendEmail(msg: { to: string; subject: string; text: string }) {
  const key = serverEnv.resendApiKey();
  if (!key) {
    if (process.env.NODE_ENV === "production") throw new Error("Email is not configured: set RESEND_API_KEY and EMAIL_FROM.");
    console.info(`[dev email] to ${msg.to}: ${msg.subject}\n${msg.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || `${brand.name} <no-reply@example.com>`,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
    }),
  });
  if (!res.ok) throw new Error(`Resend responded ${res.status}`);
}
