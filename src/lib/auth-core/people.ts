import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import * as t from "@/db/schema";
import type { Details } from "@/lib/profile-fields";

/**
 * What the Supabase triggers handle_new_user + handle_new_user_details did:
 * every new account gets a profile (role student) and a students row. Runs
 * from the Better Auth user.create.after hook, so Google and phone sign-ups
 * get the same rows as email sign-ups. Safe to run twice.
 */
export async function createPeopleRows(db: Db, u: { id: string; name: string; phoneNumber?: string | null }) {
  await db
    .insert(t.profiles)
    .values({ id: u.id, fullName: u.name ?? "", phone: u.phoneNumber ?? null })
    .onConflictDoNothing();
  await db.insert(t.students).values({ profileId: u.id }).onConflictDoNothing();
}

/** The sign-up form's details (already validated by studentDetailsSchema). */
export async function saveSignupDetails(db: Db, profileId: string, d: Details & { parentMobile: string }) {
  const row = {
    firstName: d.firstName,
    lastName: d.lastName,
    mobile: d.mobile,
    parentMobile: d.parentMobile,
    schoolName: d.schoolName,
    grade: d.grade,
    syllabus: d.syllabus,
    city: d.city,
  };
  await db
    .insert(t.profileDetails)
    .values({ profileId, ...row })
    .onConflictDoUpdate({ target: t.profileDetails.profileId, set: row });

  // Their mobile becomes the number for SMS sign-in, unless another account
  // (a sibling, say) already uses it. It counts as verified only after an OTP.
  const taken = await db.select({ id: t.user.id }).from(t.user).where(eq(t.user.phoneNumber, d.mobile)).get();
  if (!taken) await db.update(t.user).set({ phoneNumber: d.mobile }).where(eq(t.user.id, profileId));
}
