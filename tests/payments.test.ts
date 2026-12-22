import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { processRazorpayEvent, razorpayEventId, recordRazorpayEvent, verifyRazorpaySignature } from "@/lib/payments/razorpay";
import { freshDb } from "./helpers/db";

describe("Razorpay webhook signature", () => {
  // Test vector from razorpay-node's own docs: body, secret 123456, expected signature.
  const body = '{"a":1,"b":2,"c":{"d":3}}';
  const sig = "2fe04e22977002e6c7cb553adab8b460cb9e2a4970d5953cb27a8472752e3bbc";

  it("accepts Razorpay's published example", async () => {
    expect(await verifyRazorpaySignature(body, sig, "123456")).toBe(true);
    expect(await verifyRazorpaySignature(body, sig.toUpperCase(), "123456")).toBe(true);
  });
  it("rejects a wrong secret, a changed body or junk", async () => {
    expect(await verifyRazorpaySignature(body, sig, "654321")).toBe(false);
    expect(await verifyRazorpaySignature(body.replace("1", "2"), sig, "123456")).toBe(false);
    expect(await verifyRazorpaySignature(body, null, "123456")).toBe(false);
    expect(await verifyRazorpaySignature(body, "nothex", "123456")).toBe(false);
  });
  it("names events by Razorpay's id, or a body hash without one", async () => {
    expect(await razorpayEventId(body, "evt_ABC123")).toBe("razorpay:evt_ABC123");
    expect(await razorpayEventId(body, null)).toMatch(/^razorpay:sha256-[a-f0-9]{64}$/);
    expect(await razorpayEventId(body, "bad id with spaces")).toMatch(/^razorpay:sha256-/);
  });
});

describe("Razorpay event processing", () => {
  let db: Db;
  let close: () => void;

  const event = (name: string, amount: number, paymentId = "pay_1", order = "order_rzp_1") =>
    JSON.stringify({ event: name, payload: { payment: { entity: { id: paymentId, order_id: order, amount, status: "captured" } } } });

  beforeAll(async () => {
    ({ db, close } = await freshDb());
    await db.insert(t.user).values({ id: "s1", name: "s1", email: "s1@example.com" });
    await db.insert(t.profiles).values({ id: "s1", role: "student" });
    await db.insert(t.students).values({ profileId: "s1" });
    await db.insert(t.courses).values({ id: "c1", slug: "c1", title: "C1", subject: "Economics", status: "published" });
    await db.insert(t.orders).values([
      { id: "o1", userId: "s1", courseId: "c1", amountPaise: 100000, gstPaise: 18000, razorpayOrderId: "order_rzp_1" },
      { id: "o2", userId: "s1", courseId: "c1", amountPaise: 50000, gstPaise: 9000, razorpayOrderId: "order_rzp_2" },
    ]);
  });
  afterAll(() => close());

  const order = (id: string) => db.select().from(t.orders).where(eq(t.orders.id, id)).get();

  it("a captured payment marks the order paid, records an invoice and enrols the student", async () => {
    const id = "razorpay:evt_1";
    expect(await recordRazorpayEvent(db, id, event("payment.captured", 118000), "sig")).toBe(true);
    await processRazorpayEvent(db, id);
    expect((await order("o1"))?.status).toBe("paid");
    const payments = await db.select().from(t.payments);
    expect(payments).toHaveLength(1);
    expect(payments[0].invoiceNo).toMatch(/^INV-\d{4}-000001$/);
    const enrol = await db.select().from(t.enrolments).where(eq(t.enrolments.studentId, "s1")).get();
    expect(enrol?.source).toBe("purchase");
  });

  it("a repeated or re-delivered event changes nothing", async () => {
    const id = "razorpay:evt_1";
    expect(await recordRazorpayEvent(db, id, event("payment.captured", 118000), "sig")).toBe(false); // already processed
    await processRazorpayEvent(db, id);
    // Same payment again under another event id (order.paid also fires): no second payment or invoice.
    const id2 = "razorpay:evt_2";
    await recordRazorpayEvent(db, id2, event("order.paid", 118000), "sig");
    await processRazorpayEvent(db, id2);
    expect(await db.select().from(t.payments)).toHaveLength(1);
    expect(await db.select().from(t.enrolments)).toHaveLength(1);
  });

  it("never enrols on a wrong amount", async () => {
    const id = "razorpay:evt_3";
    await recordRazorpayEvent(db, id, event("payment.captured", 100, "pay_2", "order_rzp_2"), "sig");
    await processRazorpayEvent(db, id);
    expect((await order("o2"))?.status).toBe("created");
    expect(await db.select().from(t.payments)).toHaveLength(1);
  });

  it("a failed payment marks only an unpaid order failed", async () => {
    const id = "razorpay:evt_4";
    await recordRazorpayEvent(db, id, event("payment.failed", 59000, "pay_3", "order_rzp_2"), "sig");
    await processRazorpayEvent(db, id);
    expect((await order("o2"))?.status).toBe("failed");
    const id5 = "razorpay:evt_5";
    await recordRazorpayEvent(db, id5, event("payment.failed", 118000, "pay_4", "order_rzp_1"), "sig");
    await processRazorpayEvent(db, id5);
    expect((await order("o1"))?.status).toBe("paid");
  });

  it("ignores events for orders we don't know", async () => {
    const id = "razorpay:evt_6";
    await recordRazorpayEvent(db, id, event("payment.captured", 1, "pay_9", "order_unknown"), "sig");
    await processRazorpayEvent(db, id);
    const row = await db.select().from(t.webhookEvents).where(eq(t.webhookEvents.id, id)).get();
    expect(row?.processedAt).toBeInstanceOf(Date);
  });
});
