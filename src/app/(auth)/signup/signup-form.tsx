"use client";

import Link from "@/components/app-link";
import { useActionState } from "react";
import { Confetti, PasswordInput, SubmitButton } from "@/components/form-controls";
import { Turnstile } from "@/components/turnstile";
import { Field, FormMessage, Input, Select } from "@/components/ui";
import { GRADES, SYLLABUSES } from "@/lib/profile-fields";
import { signUp } from "../actions";

export function SignupForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(signUp, null);

  // Account created: a little celebration, then the next step in plain words.
  if (state?.message)
    return (
      <div className="pop-in space-y-3 rounded-2xl bg-success/10 p-6 text-center">
        <Confetti fire />
        <p className="font-display text-2xl font-semibold text-ink">You&apos;re in!</p>
        <p role="status" className="text-sm text-success">
          {state.message}
        </p>
      </div>
    );

  // After an error the server sends back what was typed; remounting the form
  // with that as default values keeps everything except the password.
  const v = state?.values ?? {};

  return (
    <form key={JSON.stringify(v)} action={action} className={`space-y-4 ${state?.error ? "nudge" : ""}`}>
      {next && <input type="hidden" name="next" value={next} />}
      <div className="grid grid-cols-2 gap-4">
        <Field label="First name">
          <Input name="firstName" autoComplete="given-name" maxLength={50} defaultValue={v.firstName} required />
        </Field>
        <Field label="Last name">
          <Input name="lastName" autoComplete="family-name" maxLength={50} defaultValue={v.lastName} required />
        </Field>
      </div>
      <Field label="Email">
        <Input name="email" type="email" autoComplete="email" defaultValue={v.email} required />
      </Field>
      <Field label="Mobile number" hint="10-digit Indian mobile number">
        <Input name="mobile" type="tel" inputMode="numeric" autoComplete="tel-national" defaultValue={v.mobile} required />
      </Field>
      <Field label="Parent / guardian mobile number" hint="Only your course teachers and the academy can see it">
        <Input name="parentMobile" type="tel" inputMode="numeric" autoComplete="off" defaultValue={v.parentMobile} required />
      </Field>
      <Field label="Password" hint="At least 8 characters">
        <PasswordInput name="password" autoComplete="new-password" minLength={8} required meter />
      </Field>
      <Field label="School name">
        <Input name="schoolName" autoComplete="organization" maxLength={120} defaultValue={v.schoolName} required />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Class / grade">
          <Select name="grade" defaultValue={v.grade ?? ""} required>
            <option value="" disabled>
              Choose
            </option>
            {GRADES.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Syllabus">
          <Select name="syllabus" defaultValue={v.syllabus ?? ""} required>
            <option value="" disabled>
              Choose
            </option>
            {SYLLABUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="City">
        <Input name="city" autoComplete="address-level2" maxLength={80} defaultValue={v.city} required />
      </Field>
      <label className="flex items-start gap-3 text-sm text-muted">
        <input name="terms" type="checkbox" required className="mt-0.5 size-5 accent-[var(--brand)]" />
        <span>
          I agree to the{" "}
          <Link href="/terms" className="text-brand-strong hover:underline">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="text-brand-strong hover:underline">
            Privacy Policy
          </Link>
          . A parent or guardian will be asked to confirm by OTP.
        </span>
      </label>
      <FormMessage state={state} />
      <Turnstile />
      <SubmitButton pending={pending} pendingLabel="Creating your account">
        Create account
      </SubmitButton>
    </form>
  );
}
