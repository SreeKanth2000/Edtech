import type { Metadata } from "next";
import Link from "@/components/app-link";
import { redirect } from "next/navigation";
import { getCurrentUser, HOME_FOR_ROLE, safeNext } from "@/lib/auth";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create your account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await getCurrentUser();
  const next = safeNext((await searchParams).next, "");
  if (user) redirect(next && user.role === "student" ? next : HOME_FOR_ROLE[user.role]);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-4xl font-semibold tracking-tight">Create a student account</h1>
        <p className="text-muted">
          Teachers: your account is created by the academy. Use the login page.
        </p>
      </div>
      <SignupForm next={next} />
      <p className="text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-semibold text-brand-strong hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
