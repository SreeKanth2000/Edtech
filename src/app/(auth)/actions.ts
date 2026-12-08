"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { HOME_FOR_ROLE, safeNext, type Role } from "@/lib/auth";
import { toE164India } from "@/lib/phone";
import { studentDetailsSchema } from "@/lib/profile-fields";

export type FormState = {
  error?: string;
  message?: string;
  step?: "code";
  phone?: string;
  /** What was typed into the sign-up form (never the password), to refill it after an error. */
  values?: Record<string, string>;
} | null;

async function origin() {
  const h = await headers();
  return h.get("origin") ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
}

/** After sign-in, send the user to `next` if given, else to their role's home. */
async function redirectAfterLogin(next: FormDataEntryValue | null): Promise<never> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user!.id).single();
  const home = HOME_FOR_ROLE[(profile?.role as Role) ?? "student"];
  redirect(safeNext(next, home));
}

// ---------- Email + password ----------
const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

export async function signInWithPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "Email or password is incorrect." };

  return redirectAfterLogin(form.get("next"));
}

// ---------- Google ----------
export async function signInWithGoogle(form: FormData) {
  const supabase = await createClient();
  const next = safeNext(form.get("next"), "");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${await origin()}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}` },
  });
  if (error || !data.url) redirect("/login?error=google");
  redirect(data.url);
}

// ---------- Phone OTP (login) ----------
export async function phoneOtp(_: FormState, form: FormData): Promise<FormState> {
  const phone = toE164India(String(form.get("phone") ?? ""));
  if (!phone) return { error: "Enter a valid 10-digit Indian mobile number." };

  const supabase = await createClient();
  const code = String(form.get("code") ?? "").trim();

  if (!code) {
    // Login only: do not create accounts from the phone tab (sign-up collects class and board).
    const { error } = await supabase.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
    if (error) return { error: "We couldn't send a code to that number. Is it registered with us?" };
    return { step: "code", phone, message: "We've sent a 6-digit code by SMS." };
  }

  const { error } = await supabase.auth.verifyOtp({ phone, token: code, type: "sms" });
  if (error) return { step: "code", phone, error: "That code is wrong or has expired." };
  return redirectAfterLogin(form.get("next"));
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
  const { firstName, lastName, email, password, mobile, parentMobile, schoolName, grade, syllabus, city } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Copied into profiles and profile_details by database triggers.
      data: {
        full_name: `${firstName} ${lastName}`,
        first_name: firstName,
        last_name: lastName,
        mobile,
        parent_mobile: parentMobile,
        school_name: schoolName,
        grade,
        syllabus,
        city,
      },
      emailRedirectTo: `${await origin()}/auth/callback?next=/learn`,
    },
  });
  if (error) return { error: error.message, values };

  // If email confirmation is off, a session exists already. /learn sends the
  // student to the consent step first when consent is switched on.
  if (data.session) redirect("/learn");
  return { message: `Check ${email} for a link to confirm your account.` };
}

// ---------- Password reset ----------
export async function requestPasswordReset(_: FormState, form: FormData): Promise<FormState> {
  const email = z.email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email address" };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${await origin()}/auth/callback?next=/reset/update`,
  });
  // Same message whether or not the account exists (no account enumeration).
  return { message: "If that email has an account, a reset link is on its way." };
}

export async function updatePassword(_: FormState, form: FormData): Promise<FormState> {
  const password = z.string().min(8).safeParse(form.get("password"));
  if (!password.success) return { error: "Password must be at least 8 characters" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) return { error: "This reset link has expired. Request a new one." };
  return redirectAfterLogin(null);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
