"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button, Field, FormMessage, Input, Select } from "@/components/ui";
import { signUp } from "../actions";

const CLASSES = Array.from({ length: 12 }, (_, i) => i + 1);
const BOARDS = [
  { value: "CBSE", label: "CBSE" },
  { value: "ICSE", label: "ICSE / ISC" },
  { value: "STATE", label: "State board" },
  { value: "OTHER", label: "Other" },
];

export function SignupForm() {
  const [state, action, pending] = useActionState(signUp, null);

  if (state?.message) return <FormMessage state={state} />;

  return (
    <form action={action} className="space-y-4">
      <Field label="Student's full name">
        <Input name="fullName" autoComplete="name" required />
      </Field>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" required />
      </Field>
      <Field label="Password" hint="At least 8 characters">
        <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Class">
          <Select name="classLevel" defaultValue="" required>
            <option value="" disabled>
              Choose
            </option>
            {CLASSES.map((c) => (
              <option key={c} value={c}>
                Class {c}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Board">
          <Select name="board" defaultValue="" required>
            <option value="" disabled>
              Choose
            </option>
            {BOARDS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <label className="flex items-start gap-3 text-sm text-muted">
        <input name="terms" type="checkbox" required className="mt-0.5 size-5 accent-[var(--brand)]" />
        <span>
          I agree to the{" "}
          <Link href="/terms" className="text-brand hover:underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="text-brand hover:underline">
            Privacy Policy
          </Link>
          . A parent or guardian will be asked to confirm by OTP.
        </span>
      </label>
      <FormMessage state={state} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
