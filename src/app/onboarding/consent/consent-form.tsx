"use client";

import Link from "@/components/app-link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/form-controls";
import { Button, Card, Field, FormMessage, Input, Select } from "@/components/ui";
import { consentFlow } from "./actions";

export function ConsentForm() {
  const [state, action, pending] = useActionState(consentFlow, null);

  if (state?.step === "code" && state.consentId) {
    return (
      <Card className="rise-in space-y-4">
        <FormMessage state={state} />
        <form action={action} className="space-y-4">
          <input type="hidden" name="intent" value="verify" />
          <input type="hidden" name="consentId" value={state.consentId} />
          <Field label="Code sent to your parent or guardian">
            <Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus />
          </Field>
          <SubmitButton pending={pending} pendingLabel="Checking">
            Confirm consent
          </SubmitButton>
        </form>
        <form action={action}>
          <input type="hidden" name="intent" value="restart" />
          <Button type="submit" variant="ghost" className="w-full">
            Wrong number? Start again
          </Button>
        </form>
      </Card>
    );
  }

  return (
    <Card>
      <form action={action} className="space-y-4">
        <input type="hidden" name="intent" value="request" />
        <Field label="Parent or guardian's name">
          <Input name="parentName" autoComplete="off" required />
        </Field>
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4">
          <Field label="Relation">
            <Select name="relation" defaultValue="" required>
              <option value="" disabled>
                Choose
              </option>
              <option>Mother</option>
              <option>Father</option>
              <option>Guardian</option>
            </Select>
          </Field>
          <Field label="Their mobile number">
            <Input name="phone" type="tel" inputMode="numeric" placeholder="98765 43210" required />
          </Field>
        </div>
        <label className="flex items-start gap-3 text-sm text-muted">
          <input name="confirm" type="checkbox" required className="mt-0.5 size-5 accent-[var(--brand)]" />
          <span>
            I am the parent or guardian and I agree to my child&apos;s data being used as described in the{" "}
            <Link href="/privacy" className="text-brand-strong hover:underline">
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        <FormMessage state={state} />
        <SubmitButton pending={pending} pendingLabel="Sending the code">
          Text them a code
        </SubmitButton>
      </form>
    </Card>
  );
}
