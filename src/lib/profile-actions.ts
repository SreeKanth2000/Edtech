"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { detailsSchema, studentDetailsSchema } from "@/lib/profile-fields";
import { createClient } from "@/lib/supabase/server";

export type ProfileFormState = { error?: string; message?: string } | null;

/** Saves the signed-in user's own details. Email isn't editable here: it's the registered address. */
export async function saveMyDetails(_: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in again." };

  const student = user.role === "student";
  const parsed = (student ? studentDetailsSchema : detailsSchema).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("profile_details").upsert({
    profile_id: user.id,
    first_name: d.firstName,
    last_name: d.lastName,
    mobile: d.mobile,
    ...("parentMobile" in d ? { parent_mobile: d.parentMobile } : {}),
    school_name: d.schoolName,
    grade: d.grade,
    syllabus: d.syllabus,
    city: d.city,
  });
  if (error) {
    console.error(error);
    return { error: "Couldn't save your details. Please try again." };
  }

  // The display name used across the app (sidebar, teachers' lists, replies).
  const { error: nameErr } = await supabase
    .from("profiles")
    .update({ full_name: `${d.firstName} ${d.lastName}` })
    .eq("id", user.id);
  if (nameErr) console.error(nameErr);

  revalidatePath("/", "layout");
  return { message: "Your details are saved." };
}
