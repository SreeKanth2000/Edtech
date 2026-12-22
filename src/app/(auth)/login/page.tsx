import type { Metadata } from "next";
import Link from "@/components/app-link";
import { redirect } from "next/navigation";
import { getCurrentUser, HOME_FOR_ROLE } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect(HOME_FOR_ROLE[user.role]);
  const { next, error } = await searchParams;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-4xl font-semibold tracking-tight">Welcome back</h1>
        <p className="text-muted">Students and teachers log in here.</p>
      </div>
      {error && (
        <p role="alert" className="pop-in rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
          Sign-in didn&apos;t complete. Please try again.
        </p>
      )}
      <LoginForm next={next} />
      <p className="text-center text-sm text-muted">
        New here?{" "}
        <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : "/signup"} className="font-semibold text-brand-strong hover:underline">
          Create a student account
        </Link>
      </p>
    </div>
  );
}
