"use client";

import Link from "@/components/app-link";
import { useActionState, useState } from "react";
import { PasswordInput, SubmitButton } from "@/components/form-controls";
import { Turnstile } from "@/components/turnstile";
import { Button, Field, FormMessage, Input } from "@/components/ui";
import { phoneOtp, signInWithGoogle, signInWithPassword } from "../actions";

type Tab = "email" | "phone";

export function LoginForm({ next }: { next?: string }) {
  const [tab, setTab] = useState<Tab>("email");
  const [emailState, emailAction, emailPending] = useActionState(signInWithPassword, null);
  const [phoneState, phoneAction, phonePending] = useActionState(phoneOtp, null);

  return (
    <div className="space-y-6">
      <form action={signInWithGoogle}>
        <input type="hidden" name="next" value={next ?? ""} />
        <Button type="submit" variant="secondary" className="w-full">
          <GoogleIcon /> Continue with Google
        </Button>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>

      {/* Segmented tabs: one white pill slides between them (translate only). */}
      <div role="tablist" aria-label="Log in with" className="relative grid grid-cols-2 rounded-xl bg-line/50 p-1">
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-lg bg-surface shadow-sm transition-[translate] duration-[var(--dur-panel)] ease-pop"
          style={{ translate: tab === "email" ? "0 0" : "100% 0" }}
        />
        {(["email", "phone"] as const).map((t) => (
          <button
            key={t}
            id={`tab-${t}`}
            role="tab"
            type="button"
            aria-selected={tab === t}
            aria-controls={`panel-${t}`}
            onClick={() => setTab(t)}
            className={`relative min-h-10 rounded-lg text-sm font-semibold transition-colors ${tab === t ? "text-ink" : "text-muted hover:text-ink"}`}
          >
            {t === "email" ? "Email" : "Mobile OTP"}
          </button>
        ))}
      </div>

      {tab === "email" ? (
        <form key="email" id="panel-email" role="tabpanel" aria-labelledby="tab-email" action={emailAction} className="rise-in space-y-4">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="Email">
            <Input name="email" type="email" autoComplete="email" required />
          </Field>
          <Field label="Password">
            <PasswordInput name="password" autoComplete="current-password" required />
          </Field>
          <div className="text-right">
            <Link href="/reset" className="text-sm text-brand-strong hover:underline">
              Forgot password?
            </Link>
          </div>
          <Turnstile />
          <FormMessage state={emailState} />
          <SubmitButton pending={emailPending} pendingLabel="Logging in">
            Log in
          </SubmitButton>
        </form>
      ) : (
        <form key="phone" id="panel-phone" role="tabpanel" aria-labelledby="tab-phone" action={phoneAction} className="rise-in space-y-4">
          <input type="hidden" name="next" value={next ?? ""} />
          <Field label="Mobile number" hint="10-digit Indian mobile number">
            <Input
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="98765 43210"
              defaultValue={phoneState?.phone?.replace("+91", "") ?? ""}
              readOnly={phoneState?.step === "code"}
              required
            />
          </Field>
          {phoneState?.step === "code" && (
            <Field label="6-digit code">
              <Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus />
            </Field>
          )}
          {phoneState?.step !== "code" && <Turnstile />}
          <FormMessage state={phoneState} />
          <SubmitButton pending={phonePending} pendingLabel={phoneState?.step === "code" ? "Checking" : "Sending"}>
            {phoneState?.step === "code" ? "Verify and log in" : "Send code"}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5">
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9l3.7-2.8z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}
