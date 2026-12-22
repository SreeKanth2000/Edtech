import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { EmptyState } from "@/components/app-shell";
import { ButtonLink } from "@/components/ui";
import { getDb } from "@/db";
import { courseForOffering } from "@/lib/data/enrol";
import { getCurrentUser, HOME_FOR_ROLE } from "@/lib/auth";

export const metadata: Metadata = { title: "Enrol" };

/**
 * The Enrol button on a public subject page lands here with the chosen
 * offering (programme + board + subject) and level. Signed-out visitors
 * create an account first and come back; students are taken to the matching
 * published course, where they enrol.
 */
export default async function EnrolLanding({ searchParams }: { searchParams: Promise<{ offering?: string; level?: string }> }) {
  const { offering, level } = await searchParams;
  const here = `/learn/enrol?${new URLSearchParams({ ...(offering ? { offering } : {}), ...(level ? { level } : {}) })}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/signup?next=${encodeURIComponent(here)}`);
  if (user.role !== "student") redirect(HOME_FOR_ROLE[user.role]);
  if (user.consentPending) redirect("/onboarding/consent");

  if (offering) {
    const course = await courseForOffering(getDb(), offering, level ?? null);
    if (course) redirect(`/learn/explore/${course.slug}`);
  }

  return (
    <EmptyState
      title="This course isn't open yet"
      body="We're still preparing it. Pick another course from your dashboard, or check back soon."
      action={<ButtonLink href="/learn/explore">Browse open courses</ButtonLink>}
    />
  );
}
