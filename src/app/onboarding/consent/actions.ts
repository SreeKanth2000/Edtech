"use server";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { serverEnv } from "@/lib/env";
import { maskPhone, toE164India } from "@/lib/phone";
import { sendOtpSms } from "@/lib/sms";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb, t } from "@/db";

export type ConsentState = {
  error?: string;
  message?: string;
  step?: "code";
  consentId?: string;
} | null;

const OTP_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_15_MIN = 3;

function hashOtp(consentId: string, code: string) {
  return createHmac("sha256", serverEnv.consentOtpSecret()).update(`${consentId}:${code}`).digest("hex");
}

async function requirePendingStudent() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/onboarding/consent");
  if (!user.consentPending) redirect("/learn");
  return user;
}

const requestSchema = z.object({
  parentName: z.string().trim().min(2, "Enter the parent or guardian's name").max(80),
  relation: z.enum(["Mother", "Father", "Guardian"], { error: "Choose a relation" }),
  phone: z.string(),
  confirm: z.literal("on", { error: "The parent or guardian must agree to the consent notice" }),
});

/** One entry point for the whole form: request a code, verify it, or start over. */
export async function consentFlow(prev: ConsentState, form: FormData): Promise<ConsentState> {
  const intent = form.get("intent");
  if (intent === "restart") return null;
  if (intent === "verify") return verifyConsent(prev, form);
  return requestConsent(prev, form);
}

/** Step 1: record the parent's details and text them a one-time code. */
async function requestConsent(_: ConsentState, form: FormData): Promise<ConsentState> {
  const user = await requirePendingStudent();
  const parsed = requestSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const phone = toE164India(parsed.data.phone);
  if (!phone) return { error: "Enter a valid 10-digit Indian mobile number." };

  const db = getDb();

  const since = new Date(Date.now() - 15 * 60_000);
  const recent = await db
    .select({ n: count() })
    .from(t.parentalConsents)
    .where(and(eq(t.parentalConsents.studentId, user.id), gte(t.parentalConsents.createdAt, since)))
    .get();
  if ((recent?.n ?? 0) >= MAX_SENDS_PER_15_MIN) {
    return { error: "Too many codes requested. Please wait 15 minutes and try again." };
  }

  // Server-only write: the id is made here so the code can be bound to it in one insert.
  const consentId = crypto.randomUUID();
  const code = String(randomInt(100000, 1000000));
  await db.insert(t.parentalConsents).values({
    id: consentId,
    studentId: user.id,
    parentName: parsed.data.parentName,
    relation: parsed.data.relation,
    parentPhone: phone,
    otpHash: hashOtp(consentId, code),
    otpExpiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60_000),
  });
  const row = { id: consentId };

  try {
    await sendOtpSms(phone, code);
  } catch {
    return { error: "We couldn't send the SMS. Check the number and try again." };
  }

  return {
    step: "code",
    consentId: row.id,
    message: `We've sent a 6-digit code to ${maskPhone(phone)}. Ask your parent or guardian for it.`,
  };
}

/** Step 2: the parent's code proves consent. */
async function verifyConsent(_: ConsentState, form: FormData): Promise<ConsentState> {
  const user = await requirePendingStudent();
  const consentId = String(form.get("consentId") ?? "");
  const code = String(form.get("code") ?? "").trim();
  if (!/^\d{6}$/.test(code)) return { step: "code", consentId, error: "Enter the 6-digit code." };

  const db = getDb();
  const row = await db
    .select({
      id: t.parentalConsents.id,
      otp_hash: t.parentalConsents.otpHash,
      otp_expires_at: t.parentalConsents.otpExpiresAt,
      attempts: t.parentalConsents.attempts,
      verified_at: t.parentalConsents.verifiedAt,
    })
    .from(t.parentalConsents)
    .where(and(eq(t.parentalConsents.id, consentId), eq(t.parentalConsents.studentId, user.id)))
    .get();

  if (!row || !row.otp_hash || row.verified_at) {
    return { error: "This code request is no longer valid. Please start again." };
  }
  if (!row.otp_expires_at || row.otp_expires_at < new Date()) {
    return { error: "The code has expired. Please request a new one." };
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    return { error: "Too many wrong attempts. Please request a new code." };
  }

  await db.update(t.parentalConsents).set({ attempts: row.attempts + 1 }).where(eq(t.parentalConsents.id, row.id));

  const expected = Buffer.from(row.otp_hash, "hex");
  const actual = Buffer.from(hashOtp(row.id, code), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    const left = MAX_ATTEMPTS - row.attempts - 1;
    return { step: "code", consentId, error: `That code is incorrect. ${left} attempt${left === 1 ? "" : "s"} left.` };
  }

  const h = await headers();
  // guard_consent_change: only this server step ever marks consent verified.
  await db.batch([
    db
      .update(t.parentalConsents)
      .set({
        verifiedAt: new Date(),
        otpHash: null,
        ipAddress: h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
        userAgent: h.get("user-agent"),
      })
      .where(eq(t.parentalConsents.id, row.id)),
    db.update(t.students).set({ consentStatus: "verified" }).where(eq(t.students.profileId, user.id)),
  ]);

  redirect("/learn");
}
