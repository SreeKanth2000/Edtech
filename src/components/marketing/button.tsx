import Link from "@/components/app-link";
import type { ComponentProps } from "react";
import { Magnetic } from "./magnetic";

type Variant = "primary" | "secondary" | "sun";
type Size = "md" | "lg";

const base =
  "group/btn relative inline-flex items-center justify-center gap-2 rounded-full font-display font-semibold " +
  "transition-[translate,scale,box-shadow] duration-300 ease-pop select-none " +
  "focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-brand-strong " +
  // Squish: pressing flattens the paper edge and squashes the button (fast, ease-out);
  // letting go springs it back with a small overshoot (the slower ease-pop above).
  "active:translate-y-[3px] active:scale-x-[1.03] active:scale-y-[0.94] active:duration-[var(--dur-press)] active:ease-out";

const sizes: Record<Size, string> = {
  md: "min-h-12 px-6 text-base",
  lg: "min-h-14 px-8 text-lg",
};

/** Chunky buttons: a darker "paper edge" shadow underneath that flattens when pressed. */
const variants: Record<Variant, string> = {
  primary:
    "bg-brand-strong text-brand-ink shadow-[0_5px_0_0_#0f3f94,0_14px_28px_-10px_rgba(26,95,214,0.6)] " +
    "hover:-translate-y-0.5 hover:shadow-[0_7px_0_0_#0f3f94,0_18px_34px_-10px_rgba(26,95,214,0.65)] active:shadow-[0_2px_0_0_#0f3f94]",
  secondary:
    "bg-surface text-ink ring-2 ring-ink/12 shadow-[0_5px_0_0_rgba(27,35,64,0.12)] " +
    "hover:-translate-y-0.5 hover:ring-ink/25 active:shadow-[0_2px_0_0_rgba(27,35,64,0.12)]",
  sun:
    "bg-accent text-[#1b2340] shadow-[0_5px_0_0_#c9921a,0_14px_28px_-10px_rgba(201,146,26,0.6)] " +
    "hover:-translate-y-0.5 hover:shadow-[0_7px_0_0_#c9921a,0_18px_34px_-10px_rgba(201,146,26,0.65)] active:shadow-[0_2px_0_0_#c9921a]",
};

type Props = ComponentProps<typeof Link> & {
  variant?: Variant;
  size?: Size;
  /** Magnetic pull; on by default for primary and sun buttons. */
  magnetic?: boolean;
  /** Classes for the magnetic wrapper (e.g. "w-full sm:w-auto" for full-width phone buttons). */
  wrapperClassName?: string;
};

/**
 * Marketing-site button link. Primary and "sun" buttons are magnetic and burst
 * paper on click. The label sits in data-magnetic-label so it moves a little
 * further than the button.
 */
export function MarketingButton({
  variant = "primary",
  size = "md",
  magnetic,
  className = "",
  wrapperClassName = "",
  children,
  ...props
}: Props) {
  const isLoud = variant !== "secondary";
  const link = (
    <Link
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      data-burst={isLoud ? "" : undefined}
      {...props}
    >
      <span data-magnetic-label className="inline-flex items-center gap-2">
        {children}
      </span>
    </Link>
  );
  return (magnetic ?? isLoud) ? <Magnetic className={wrapperClassName}>{link}</Magnetic> : link;
}

type ActionProps = ComponentProps<"button"> & { variant?: Variant; size?: Size; magnetic?: boolean; wrapperClassName?: string };

/** The same chunky button as a real <button>, for actions (e.g. Enrol) rather than links. */
export function MarketingActionButton({
  variant = "primary",
  size = "md",
  magnetic,
  className = "",
  wrapperClassName = "",
  type = "button",
  children,
  ...props
}: ActionProps) {
  const isLoud = variant !== "secondary";
  const button = (
    <button
      type={type}
      className={`${base} ${sizes[size]} ${variants[variant]} disabled:cursor-wait ${className}`}
      data-burst={isLoud ? "" : undefined}
      {...props}
    >
      <span data-magnetic-label className="inline-flex items-center gap-2">
        {children}
      </span>
    </button>
  );
  return (magnetic ?? isLoud) ? <Magnetic className={wrapperClassName}>{button}</Magnetic> : button;
}
