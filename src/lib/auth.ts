import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { getAuth } from "@/lib/auth-core/server";
import type { Actor } from "@/lib/permissions";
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
/**
 * Whether a user must still get parental consent before using the portal:
 * only students, only while REQUIRE_PARENT_CONSENT is on, until a parent verifies.
 */
export function needsParentConsent(role: Role, consentStatus: string | null | undefined): boolean {
  return role === "student" && serverEnv.requireParentConsent() && consentStatus !== "verified";
}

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
  // Read the request first: it marks the page dynamic before anything touches the database.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const { user } = session;

  const profile = await getDb()
    .select({ role: t.profiles.role, fullName: t.profiles.fullName, consent: t.students.consentStatus })
    .from(t.profiles)
    .leftJoin(t.students, eq(t.students.profileId, t.profiles.id))
    .where(eq(t.profiles.id, user.id))
    .get();
  if (!profile) return null;

  return {
    id: user.id,
    email: user.email.endsWith("@phone.invalid") ? null : user.email,
    role: profile.role,
    fullName: profile.fullName || user.name || "there",
    consentPending: needsParentConsent(profile.role as Role, profile.consent),
  };
});

/** The signed-in user as a permissions Actor (id + role), or null. */
export async function getActor(): Promise<Actor> {
  const u = await getCurrentUser();
  return u ? { id: u.id, role: u.role } : null;
}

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
