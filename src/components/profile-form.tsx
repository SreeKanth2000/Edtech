"use client";

import { startTransition, useActionState } from "react";
import { Button, Field, FormMessage, Input, Select } from "@/components/ui";
import { saveMyDetails } from "@/lib/profile-actions";
import { GRADES, mobileForInput, SYLLABUSES } from "@/lib/profile-fields";

type Details = {
  firstName: string;
  lastName: string;
  mobile: string | null;
  parentMobile: string | null;
  schoolName: string;
  grade: string;
  syllabus: string;
  city: string;
};

/** Edit your own details. Email is the registered address and can't be changed here. */
export function ProfileForm({ email, details, teacher = false }: { email: string; details: Details; teacher?: boolean }) {
  const [state, action, pending] = useActionState(saveMyDetails, null);

  return (
    <form
      // Submitting through onSubmit (not the action prop) keeps what was typed if saving fails.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="max-w-2xl space-y-4 rounded-2xl border border-line bg-surface p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name">
          <Input name="firstName" autoComplete="given-name" maxLength={50} defaultValue={details.firstName} required />
        </Field>
        <Field label="Last name">
          <Input name="lastName" autoComplete="family-name" maxLength={50} defaultValue={details.lastName} required />
        </Field>
      </div>
      <Field label="Email" hint="Your registered email. It's used to log in, so it can't be changed here.">
        <Input id="email" name="email" autoComplete="email" value={email} readOnly disabled />
      </Field>
      <Field label="Mobile number" hint="10-digit Indian mobile number">
        <Input name="mobile" type="tel" inputMode="numeric" autoComplete="tel-national" defaultValue={mobileForInput(details.mobile)} required />
      </Field>
      {!teacher && (
        <Field label="Parent / guardian mobile number" hint="10-digit Indian mobile number">
          <Input name="parentMobile" type="tel" inputMode="numeric" autoComplete="off" defaultValue={mobileForInput(details.parentMobile)} required />
        </Field>
      )}
      <Field label="School name">
        <Input name="schoolName" autoComplete="organization" maxLength={120} defaultValue={details.schoolName} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={teacher ? "Class / grade you teach" : "Class / grade"}>
          <Select name="grade" defaultValue={details.grade} required>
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
        <Field label={teacher ? "Syllabus you teach" : "Syllabus"}>
          <Select name="syllabus" defaultValue={details.syllabus} required>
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
        <Input name="city" autoComplete="address-level2" maxLength={80} defaultValue={details.city} required />
      </Field>
      <FormMessage state={state} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save details"}
      </Button>
    </form>
  );
}
