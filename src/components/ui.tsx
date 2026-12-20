import Link from "@/components/app-link";
import type { ComponentProps, ReactNode } from "react";

type ButtonVariant = "primary" | "secondary" | "ghost";

/*
 * Press feedback on every button: a quick squash to 97% (--dur-press, ease-out)
 * that springs back on release (ease-pop). Colour changes use the house curve.
 */
const buttonBase =
  "inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold " +
  "transition-[scale,background-color,border-color,color,filter,opacity] duration-[var(--dur-panel)] ease-pop " +
  "active:scale-[0.97] active:duration-[var(--dur-press)] active:ease-out " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-strong " +
  "disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-brand-strong text-brand-ink shadow-[0_6px_16px_-8px_rgb(26_95_214/0.7)] hover:brightness-110",
  secondary: "border border-line bg-surface text-ink hover:border-brand-strong/50",
  ghost: "text-muted hover:text-ink",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button className={`${buttonBase} ${buttonVariants[variant]} ${className}`} {...props} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link className={`${buttonBase} ${buttonVariants[variant]} ${className}`} {...props} />;
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="group/field block space-y-1.5">
      <span className="text-sm font-medium transition-colors group-focus-within/field:text-brand-strong">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-muted">{hint}</span>}
      {error && (
        <span role="alert" className="pop-in block text-xs font-medium text-danger">
          {error}
        </span>
      )}
    </label>
  );
}

/* Focus: the border warms to brand blue and a soft glow fades in around it (box-shadow,
   nothing moves). Fields left invalid after the user has typed turn red instead. */
export const inputClass =
  "block w-full min-h-11 rounded-xl border border-line bg-surface px-3.5 text-base text-ink " +
  "transition-[border-color,box-shadow] duration-[var(--dur-ui)] ease-out " +
  "placeholder:text-muted hover:border-ink/25 focus:border-brand focus:outline-none " +
  "focus:shadow-[0_0_0_4px_color-mix(in_oklab,var(--brand)_22%,transparent),0_8px_24px_-12px_color-mix(in_oklab,var(--brand)_60%,transparent)] " +
  "user-invalid:border-danger user-invalid:focus:shadow-[0_0_0_4px_color-mix(in_oklab,var(--danger)_20%,transparent)]";

export function Input(props: ComponentProps<"input">) {
  return <input className={inputClass} {...props} />;
}

export function Select(props: ComponentProps<"select">) {
  return <select className={inputClass} {...props} />;
}

export function Card({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={`rounded-2xl border border-line bg-surface p-6 ${className}`} {...props} />;
}

/** A card that lifts toward the pointer on hover (desktop only); see .lift in globals.css. */
export function LiftCard({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={`lift rounded-2xl border border-line bg-surface p-6 ${className}`} {...props} />;
}

export function FormMessage({ state }: { state?: { error?: string; message?: string } | null }) {
  if (!state) return null;
  if (state.error)
    return (
      <p key={state.error} role="alert" className="pop-in rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
        {state.error}
      </p>
    );
  if (state.message)
    return (
      <p key={state.message} role="status" className="pop-in rounded-xl bg-success/10 px-3.5 py-2.5 text-sm text-success">
        {state.message}
      </p>
    );
  return null;
}
