import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { ensureStudentTeacher } from "@/lib/data/teacher-assignment";
import { t, type Db } from "@/db";

/*
 * Razorpay webhooks. The route (/api/webhooks/razorpay) only verifies the
 * signature, records the event once and queues it, so Razorpay gets a fast
 * 200. The queue then calls processRazorpayEvent, which is safe to run any
 * number of times for the same event: the order update, payment row and
 * enrolment are all conditional or keyed, and the event is marked processed.
 */

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** HMAC-SHA256 of the raw body with the webhook secret, compared in constant time. */
export async function verifyRazorpaySignature(body: string, signature: string | null, secret: string) {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(body)));
  const given = signature.toLowerCase();
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

/** Our id for an event: Razorpay's event id header, or a hash of the body if it is missing. */
export async function razorpayEventId(body: string, headerId: string | null) {
  if (headerId && /^[\w-]{1,100}$/.test(headerId)) return `razorpay:${headerId}`;
  return `razorpay:sha256-${hex(await crypto.subtle.digest("SHA-256", enc.encode(body)))}`;
}

/**
 * Stores a verified event unless it is already stored. Returns whether it
 * still needs processing (new, or stored earlier but never processed).
 */
export async function recordRazorpayEvent(db: Db, eventId: string, body: string, signature: string) {
  await db
    .insert(t.webhookEvents)
    .values({ id: eventId, payload: JSON.stringify({ signature, body }) })
    .onConflictDoNothing();
  const row = await db.select({ processedAt: t.webhookEvents.processedAt }).from(t.webhookEvents).where(eq(t.webhookEvents.id, eventId)).get();
  return !row?.processedAt;
}

type RazorpayPayment = { id?: string; order_id?: string; amount?: number; status?: string };

/** Next invoice number for this year: INV-YYYY-000001. */
async function nextInvoiceNo(db: Db, now = new Date()) {
  const year = now.getUTCFullYear();
  const [row] = await db
    .insert(t.counters)
    .values({ name: `invoice-${year}`, value: 1 })
    .onConflictDoUpdate({ target: t.counters.name, set: { value: sql`${t.counters.value} + 1` } })
    .returning({ value: t.counters.value });
  return `INV-${year}-${String(row.value).padStart(6, "0")}`;
}

/** Applies one stored event. Idempotent; throws only on errors worth retrying. */
export async function processRazorpayEvent(db: Db, eventId: string): Promise<void> {
  const stored = await db.select().from(t.webhookEvents).where(eq(t.webhookEvents.id, eventId)).get();
  if (!stored || stored.processedAt || !stored.payload) return;
  const done = db.update(t.webhookEvents).set({ processedAt: new Date() }).where(eq(t.webhookEvents.id, eventId));

  const { signature, body } = JSON.parse(stored.payload) as { signature: string; body: string };
  const event = JSON.parse(body) as { event?: string; payload?: { payment?: { entity?: RazorpayPayment } } };
  const payment = event.payload?.payment?.entity;
  const orderRef = payment?.order_id;
  if (!orderRef) {
    await done; // not about one of our orders
    return;
  }

  const order = await db.select().from(t.orders).where(eq(t.orders.razorpayOrderId, orderRef)).get();
  if (!order) {
    console.warn(`Razorpay ${event.event} for unknown order ${orderRef}`);
    await done;
    return;
  }

  if (event.event === "payment.failed") {
    await db.batch([
      db.update(t.orders).set({ status: "failed" }).where(and(eq(t.orders.id, order.id), eq(t.orders.status, "created"))),
      done,
    ]);
    return;
  }

  if (event.event !== "payment.captured" && event.event !== "order.paid") {
    await done;
    return;
  }

  const due = order.amountPaise + order.gstPaise;
  if (!payment?.id || payment.amount !== due) {
    // Never enrol on a mismatched amount; this needs a person to look at it.
    console.error(`Razorpay amount mismatch on order ${order.id}: paid ${payment?.amount}, due ${due}`);
    await done;
    return;
  }

  const existing = await db.select({ id: t.payments.id }).from(t.payments).where(eq(t.payments.razorpayPaymentId, payment.id)).get();
  const writes = [
    db.update(t.orders).set({ status: "paid" }).where(eq(t.orders.id, order.id)),
    db
      .insert(t.enrolments)
      .values({ studentId: order.userId, courseId: order.courseId, source: "purchase" })
      .onConflictDoUpdate({
        target: [t.enrolments.studentId, t.enrolments.courseId],
        set: { source: "purchase", expiresAt: null },
      }),
    done,
  ] as const;
  if (existing) {
    await db.batch(writes);
    await ensureStudentTeacher(db, order.userId, order.courseId);
    return;
  }
  const invoiceNo = await nextInvoiceNo(db);
  await db.batch([
    db
      .insert(t.payments)
      .values({ orderId: order.id, razorpayPaymentId: payment.id, razorpaySignature: signature, invoiceNo })
      .onConflictDoNothing(),
    ...writes,
  ]);
  await ensureStudentTeacher(db, order.userId, order.courseId);
}
