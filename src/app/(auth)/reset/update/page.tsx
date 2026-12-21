"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { PasswordInput, SubmitButton } from "@/components/form-controls";
import { Field, FormMessage } from "@/components/ui";
import { updatePassword } from "../../actions";

export default function UpdatePasswordPage() {
  return (
    <Suspense>
      <UpdatePasswordForm />
    </Suspense>
  );
}

function UpdatePasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, null);
  // Better Auth's reset link lands here with ?token=…
  const token = useSearchParams().get("token") ?? "";
  return (
    <div className="space-y-8">
      <h1 className="font-display text-4xl font-semibold tracking-tight">Choose a new password</h1>
      <form action={action} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" hint="At least 8 characters">
          <PasswordInput name="password" autoComplete="new-password" minLength={8} required meter />
        </Field>
        <FormMessage state={state} />
        <SubmitButton pending={pending} pendingLabel="Saving">
          Save and continue
        </SubmitButton>
      </form>
    </div>
  );
}
