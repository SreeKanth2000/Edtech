import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { brand } from "@/config/brand";
import { getCurrentUser } from "@/lib/auth";
import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Parent or guardian consent" };

export default async function ConsentPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/onboarding/consent");
  if (user.role !== "student" || user.consentVerified) redirect("/learn");

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-5 py-12">
      <Link href="/" className="mb-8 text-2xl font-bold tracking-tight text-brand">
        {brand.name}
      </Link>
      <div className="space-y-2">
        <p className="text-sm font-semibold text-brand">One last step</p>
        <h1 className="text-3xl font-bold tracking-tight">Ask a parent or guardian to confirm</h1>
        <p className="text-muted">
          Indian law asks us to get a parent or guardian&apos;s consent before a student under 18 uses{" "}
          {brand.name}. We&apos;ll text them a code. They don&apos;t need an account.
        </p>
      </div>
      <div className="mt-8">
        <ConsentForm />
      </div>
    </main>
  );
}
