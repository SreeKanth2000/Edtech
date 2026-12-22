import { getDb } from "@/db";
import { serverEnv } from "@/lib/env";
import { enqueue } from "@/lib/jobs/queue";
import { razorpayEventId, recordRazorpayEvent, verifyRazorpaySignature } from "@/lib/payments/razorpay";

/**
 * Razorpay webhook (Dashboard -> Webhooks: payment.captured, order.paid,
 * payment.failed). Verifies the signature, stores the event once, queues it
 * and answers 200 at once. Razorpay retries non-2xx answers, and a retried or
 * duplicate event is a no-op here.
 */
export async function POST(req: Request) {
  const secret = serverEnv.razorpayWebhookSecret();
  if (!secret) return new Response("Payments are not configured", { status: 503 });

  const body = await req.text();
  if (body.length > 1_000_000) return new Response(null, { status: 413 });
  const signature = req.headers.get("x-razorpay-signature");
  if (!(await verifyRazorpaySignature(body, signature, secret))) return new Response("Bad signature", { status: 400 });

  const db = getDb();
  const eventId = await razorpayEventId(body, req.headers.get("x-razorpay-event-id"));
  if (await recordRazorpayEvent(db, eventId, body, signature!)) {
    await enqueue({ type: "payment.webhook", eventId });
  }
  return Response.json({ ok: true });
}
