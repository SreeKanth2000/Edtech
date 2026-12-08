import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { ProfileForm } from "@/components/profile-form";
import { requireRole } from "@/lib/auth";
import { getMyDetails } from "@/lib/profile-details";

export const metadata: Metadata = { title: "Profile" };

export default async function StudentProfile() {
  const user = await requireRole("student");
  const { details } = await getMyDetails(user.id, user.fullName, true);
  return (
    <>
      <PageHeader title="Profile" description="Your details. Only you, your course teachers and the academy's admins can see them." />
      <ProfileForm email={user.email ?? ""} details={details} />
    </>
  );
}
