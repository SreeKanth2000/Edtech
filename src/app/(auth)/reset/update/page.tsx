"use client";

import { useActionState } from "react";
import { Button, Field, FormMessage, Input } from "@/components/ui";
import { updatePassword } from "../../actions";

export default function UpdatePasswordPage() {
  const [state, action, pending] = useActionState(updatePassword, null);
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold tracking-tight">Choose a new password</h1>
      <form action={action} className="space-y-4">
        <Field label="New password" hint="At least 8 characters">
          <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <FormMessage state={state} />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Saving…" : "Save and continue"}
        </Button>
      </form>
    </div>
  );
}
