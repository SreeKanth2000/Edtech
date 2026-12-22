"use client";

import Link from "@/components/app-link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/form-controls";
import { Turnstile } from "@/components/turnstile";
import { Field, FormMessage, Input } from "@/components/ui";
import { requestPasswordReset } from "../actions";

export default function ResetPage() {
  const [state, action, pending] = useActionState(requestPasswordReset, null);
  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-4xl font-semibold tracking-tight">Reset your password</h1>
        <p className="text-muted">We&apos;ll email you a link to choose a new one.</p>
      </div>
      <form action={action} className="space-y-4">
        <Field label="Email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <FormMessage state={state} />
        <Turnstile />
        <SubmitButton pending={pending} done={Boolean(state?.message)} pendingLabel="Sending">
          Send reset link
        </SubmitButton>
      </form>
      <p className="text-center text-sm">
        <Link href="/login" className="text-brand-strong hover:underline">
          Back to log in
        </Link>
      </p>
    </div>
  );
}
