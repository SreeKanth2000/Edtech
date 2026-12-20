import Link from "@/components/app-link";

/** Shown on a dashboard while the person's profile details are incomplete. */
export function ProfileNudge({ href }: { href: string }) {
  return (
    <p className="mb-6 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
      Please complete your profile: name, mobile number, school, class / grade, syllabus and city.{" "}
      <Link href={href} className="font-semibold text-brand-strong hover:underline">
        Complete profile
      </Link>
    </p>
  );
}
