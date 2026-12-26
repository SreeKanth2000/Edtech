import "server-only";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";

export type MyDetails = {
  firstName: string;
  lastName: string;
  mobile: string | null;
  schoolName: string;
  grade: string;
  syllabus: string;
  city: string;
};

/**
 * The signed-in user's details, falling back to their display name for an
 * account made before details existed.
 */
export async function getMyDetails(
  userId: string,
  fullName: string,
): Promise<{ details: MyDetails; complete: boolean }> {
  const data = await getDb().select().from(t.profileDetails).where(eq(t.profileDetails.profileId, userId)).get();

  const [first, ...rest] = fullName.includes("@") ? [""] : fullName.trim().split(/\s+/);
  const details: MyDetails = {
    firstName: (data?.firstName ?? null) ?? first ?? "",
    lastName: (data?.lastName ?? null) ?? rest.join(" "),
    mobile: (data?.mobile ?? null) ?? null,
    schoolName: (data?.schoolName ?? null) ?? "",
    grade: (data?.grade ?? null) ?? "",
    syllabus: (data?.syllabus ?? null) ?? "",
    city: (data?.city ?? null) ?? "",
  };
  const complete = Boolean(
    details.firstName &&
      details.lastName &&
      details.mobile &&
      details.schoolName &&
      details.grade &&
      details.syllabus &&
      details.city,
  );
  return { details, complete };
}
