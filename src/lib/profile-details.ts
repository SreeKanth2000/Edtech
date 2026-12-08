import "server-only";
import { createClient } from "@/lib/supabase/server";

export type MyDetails = {
  firstName: string;
  lastName: string;
  mobile: string | null;
  parentMobile: string | null;
  schoolName: string;
  grade: string;
  syllabus: string;
  city: string;
};

/**
 * The signed-in user's details, falling back to their display name for an
 * account made before details existed. Students also need a parent's number
 * to be complete.
 */
export async function getMyDetails(
  userId: string,
  fullName: string,
  student = false,
): Promise<{ details: MyDetails; complete: boolean }> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profile_details")
    .select("first_name, last_name, mobile, parent_mobile, school_name, grade, syllabus, city")
    .eq("profile_id", userId)
    .maybeSingle();

  const [first, ...rest] = fullName.includes("@") ? [""] : fullName.trim().split(/\s+/);
  const details: MyDetails = {
    firstName: (data?.first_name as string | null) ?? first ?? "",
    lastName: (data?.last_name as string | null) ?? rest.join(" "),
    mobile: (data?.mobile as string | null) ?? null,
    parentMobile: (data?.parent_mobile as string | null) ?? null,
    schoolName: (data?.school_name as string | null) ?? "",
    grade: (data?.grade as string | null) ?? "",
    syllabus: (data?.syllabus as string | null) ?? "",
    city: (data?.city as string | null) ?? "",
  };
  const complete = Boolean(
    details.firstName &&
      details.lastName &&
      details.mobile &&
      (!student || details.parentMobile) &&
      details.schoolName &&
      details.grade &&
      details.syllabus &&
      details.city,
  );
  return { details, complete };
}
