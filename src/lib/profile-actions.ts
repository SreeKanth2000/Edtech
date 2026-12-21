"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth";
import { getDb, t } from "@/db";
import { detailsSchema, studentDetailsSchema } from "@/lib/profile-fields";

export type ProfileFormState = { error?: string; message?: string } | null;

/** Saves the signed-in user's own details (canEditProfile: self only). Email isn't editable here. */
export async function saveMyDetails(_: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in again." };

  const student = user.role === "student";
  const parsed = (student ? studentDetailsSchema : detailsSchema).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const row = {
    firstName: d.firstName,
    lastName: d.lastName,
    mobile: d.mobile,
    ...("parentMobile" in d ? { parentMobile: d.parentMobile as string } : {}),
    schoolName: d.schoolName,
    grade: d.grade,
    syllabus: d.syllabus,
    city: d.city,
  };
  const db = getDb();
  try {
    await db.batch([
      db.insert(t.profileDetails).values({ profileId: user.id, ...row }).onConflictDoUpdate({ target: t.profileDetails.profileId, set: row }),
      // The display name used across the app (sidebar, teachers' lists, replies).
      db.update(t.profiles).set({ fullName: `${d.firstName} ${d.lastName}` }).where(eq(t.profiles.id, user.id)),
    ]);
  } catch (err) {
    console.error(err);
    return { error: "Couldn't save your details. Please try again." };
  }

  revalidatePath("/", "layout");
  return { message: "Your details are saved." };
}
