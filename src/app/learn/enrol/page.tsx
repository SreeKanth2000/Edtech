import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app-shell";
import { ButtonLink } from "@/components/ui";
import { getDb } from "@/db";
import { courseForOffering, courseForOfferingOrDraft, enrolFree } from "@/lib/data/enrol";
import { getCurrentUser, HOME_FOR_ROLE } from "@/lib/auth";
import { isFreeEnrolment } from "@/lib/enrolment-mode";

export const metadata: Metadata = { title: "Enrol" };

/**
 * The Enrol button on a public subject page lands here with the chosen
 * offering (programme + board + subject) and level, after a visitor signs up.
 * With free enrolment the student is enrolled straight away, in any course for
 * that subject page (also one still being prepared), and sent to My courses
 * with the "You're enrolled" message.
 */
export default async function EnrolLanding({ searchParams }: { searchParams: Promise<{ offering?: string; level?: string }> }) {
  const { offering, level } = await searchParams;
  const here = `/learn/enrol?${new URLSearchParams({ ...(offering ? { offering } : {}), ...(level ? { level } : {}) })}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/signup?next=${encodeURIComponent(here)}`);
  if (user.role !== "student") redirect(HOME_FOR_ROLE[user.role]);
  if (user.consentPending) redirect("/onboarding/consent");
  if (!offering) redirect("/courses");

  const db = getDb();
  if (isFreeEnrolment()) {
    const found = await courseForOfferingOrDraft(db, offering, level ?? null);
    const course = found ? await enrolFree(db, user.id, found.id) : null;
    if (course) redirect(`/learn/courses?enrolled=${encodeURIComponent(course.slug)}`);
  } else {
    const course = await courseForOffering(db, offering, level ?? null);
    if (course) redirect(`/learn/explore/${course.slug}`);
  }

  return (
    <EmptyState
      title="We couldn't find that subject"
      body="Pick a course from the Courses page and press Enrol again."
      action={<ButtonLink href="/courses">Browse courses</ButtonLink>}
    />
  );
}
