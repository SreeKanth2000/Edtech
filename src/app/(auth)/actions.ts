"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, t } from "@/db";
import { getAuth } from "@/lib/auth-core/server";
import { saveSignupDetails } from "@/lib/auth-core/people";
import { HOME_FOR_ROLE, safeNext } from "@/lib/auth";
import { toE164India } from "@/lib/phone";
import { passesBotCheck } from "@/lib/turnstile";
import { studentDetailsSchema } from "@/lib/profile-fields";

export type FormState = {
  error?: string;
  message?: string;
  step?: "code";
  phone?: string;
  /** What was typed into the sign-up form (never the password), to refill it after an error. */
  values?: Record<string, string>;
} | null;

/**
 * Shown when the Turnstile bot check fails. These actions call Better Auth
 * in-process, so they check Turnstile themselves (lib/turnstile); Better
 * Auth's captcha plugin guards the same flows on the public /api/auth routes.
 */
const CAPTCHA_MESSAGE = "Please complete the security check, then try again.";

/** After sign-in, send the user to `next` if given, else to their role's home. */
async function redirectAfterLogin(userId: string, next: FormDataEntryValue | null): Promise<never> {
  const profile = await getDb().select({ role: t.profiles.role }).from(t.profiles).where(eq(t.profiles.id, userId)).get();
  redirect(safeNext(next, HOME_FOR_ROLE[profile?.role ?? "student"]));
}

// ---------- Email + password ----------
const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export async function signInWithPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (!(await passesBotCheck(form))) return { error: CAPTCHA_MESSAGE };

  let userId: string;
  try {
    const res = await getAuth().api.signInEmail({ body: parsed.data, headers: await headers() });
    userId = res.user.id;
  } catch (err) {
    // A wrong email or password is a 401; anything else (the database refusing writes, say) is ours.
    const status = (err as { statusCode?: number } | null)?.statusCode;
    if (status === 401 || (err as { status?: string } | null)?.status === "UNAUTHORIZED") return { error: "Email or password is incorrect." };
    console.error("signIn failed", err);
    return { error: "We couldn't sign you in just now. Please try again in a few minutes." };
  }
  return redirectAfterLogin(userId, form.get("next"));
}

// ---------- Google ----------
export async function signInWithGoogle(form: FormData) {
  const next = safeNext(form.get("next"), "");
  let url: string | undefined;
  try {
    const res = await getAuth().api.signInSocial({
      body: { provider: "google", callbackURL: next || "/login", errorCallbackURL: "/login?error=google" },
      headers: await headers(),
    });
    url = res.url;
  } catch {
    url = undefined;
  }
  redirect(url ?? "/login?error=google");
}

// ---------- Phone OTP (login) ----------
export async function phoneOtp(_: FormState, form: FormData): Promise<FormState> {
  const phone = toE164India(String(form.get("phone") ?? ""));
  if (!phone) return { error: "Enter a valid 10-digit Indian mobile number." };
  const code = String(form.get("code") ?? "").trim();
  const auth = getAuth();

  if (!code) {
    if (!(await passesBotCheck(form))) return { error: CAPTCHA_MESSAGE };
    // Login only: no accounts are made from the phone tab (sign-up collects class and board).
    const known = await getDb().select({ id: t.user.id }).from(t.user).where(eq(t.user.phoneNumber, phone)).get();
    if (!known) return { error: "We couldn't send a code to that number. Is it registered with us?" };
    try {
      await auth.api.sendPhoneNumberOTP({ body: { phoneNumber: phone }, headers: await headers() });
    } catch {
      return { error: "We couldn't send a code to that number. Try again in a minute." };
    }
    return { step: "code", phone, message: "We've sent a 6-digit code by SMS." };
  }

  let userId: string;
  try {
    const res = await auth.api.verifyPhoneNumber({ body: { phoneNumber: phone, code }, headers: await headers() });
    if (!res?.user) throw new Error("no user");
    userId = res.user.id;
  } catch {
    return { step: "code", phone, error: "That code is wrong or has expired." };
  }
  return redirectAfterLogin(userId, form.get("next"));
}

// ---------- Sign up (students only; teachers are invited by admin) ----------
const signupSchema = studentDetailsSchema.extend({
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  terms: z.literal("on", { error: "Please accept the Terms and Privacy Policy" }),
});

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  const keep = ["firstName", "lastName", "email", "mobile", "parentMobile", "schoolName", "grade", "syllabus", "city"];
  const values = Object.fromEntries(keep.map((k) => [k, String(form.get(k) ?? "")]));
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  if (!(await passesBotCheck(form))) return { error: CAPTCHA_MESSAGE, values };
  const { email, password, ...rest } = parsed.data;
  const { terms, ...details } = rest;
  void terms;

  try {
    // The user.create hook adds the profile and students rows.
    const res = await getAuth().api.signUpEmail({
      body: { name: `${details.firstName} ${details.lastName}`, email, password },
      headers: await headers(),
    });
    await saveSignupDetails(getDb(), res.user.id, details);
  } catch (err) {
    console.error("signUp failed", err);
    const msg = err instanceof Error && /exist/i.test(err.message) ? "An account with that email already exists. Try signing in." : "We couldn't create your account. Please try again.";
    return { error: msg, values };
  }
  // Signed in straight away. /learn sends the student to the consent step first when it is switched on.
  // Back to where they were heading (e.g. enrolling in a course), else the dashboard.
  redirect(safeNext(form.get("next"), "/learn"));
}

// ---------- Password reset ----------
export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const email = z.email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email address" };
  if (!(await passesBotCheck(form))) return { error: CAPTCHA_MESSAGE };
  try {
    await getAuth().api.requestPasswordReset({ body: { email: email.data, redirectTo: "/reset/update" }, headers: await headers() });
  } catch {
    // Same answer either way (no account enumeration).
  }
  return { message: "If that email has an account, a reset link is on its way." };
}

export async function updatePassword(_: FormState, form: FormData): Promise<FormState> {
  const password = z.string().min(8).safeParse(form.get("password"));
  if (!password.success) return { error: "Password must be at least 8 characters" };
  const token = String(form.get("token") ?? "");
  if (!token) return { error: "This reset link has expired. Request a new one." };
  try {
    await getAuth().api.resetPassword({ body: { newPassword: password.data, token }, headers: await headers() });
  } catch {
    return { error: "This reset link has expired. Request a new one." };
  }
  redirect("/login?reset=1");
}

export async function signOut() {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/");
}
