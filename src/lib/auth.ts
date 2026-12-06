import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";

export type Role = "student" | "teacher" | "admin";

export type CurrentUser = {
  id: string;
  email: string | null;
  role: Role;
  fullName: string;
  /**
   * True for a student who must still get parental consent: consent is
   * switched on (REQUIRE_PARENT_CONSENT) and no parent has verified yet.
   */
  consentPending: boolean;
};

/** Where each role lands after signing in. */
export const HOME_FOR_ROLE: Record<Role, string> = {
  student: "/learn",
  teacher: "/teach",
  admin: "/admin",
};

/** Only allow same-site relative redirects (prevents open-redirect attacks). */
export function safeNext(next: unknown, fallback = "/"): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

/** The signed-in user with their role, or null. Cached for one request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name, students(consent_status)")
    .eq("id", user.id)
    .single();
  if (!profile) return null;

  const student = Array.isArray(profile.students) ? profile.students[0] : profile.students;

  return {
    id: user.id,
    email: user.email ?? null,
    role: profile.role as Role,
    fullName: profile.full_name || user.email || "there",
    consentPending:
      profile.role === "student" &&
      serverEnv.requireParentConsent() &&
      student?.consent_status !== "verified",
  };
});

/**
 * Guard for an app area. Redirects anonymous users to login and users with
 * another role to their own home. Students without parental consent are
 * sent to the consent step first, when consent is switched on.
 */
export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== role) redirect(HOME_FOR_ROLE[user.role]);
  if (user.consentPending) redirect("/onboarding/consent");
  return user;
}
