"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";

type Props = ComponentProps<typeof NextLink>;

const depth = (p: string) => p.split("/").filter(Boolean).length;
const area = (p: string) => p.split("/").filter(Boolean)[0] ?? "";

/** Forward if the target is deeper, back if shallower, same-level otherwise. */
export function directionFor(from: string, to: string): "forward" | "back" | "same" {
  if (area(from) !== area(to) && depth(to) === depth(from)) return "same";
  if (depth(to) > depth(from)) return "forward";
  if (depth(to) < depth(from)) return "back";
  return "same";
}

/**
 * next/link with a transition type picked from where it goes (see
 * PageTransition). Pass transitionTypes to override. Hash and same-page links
 * get no type, so they don't animate the page.
 */
export default function Link({ transitionTypes, ...props }: Props) {
  const from = usePathname();
  const href = typeof props.href === "string" ? props.href : (props.href.pathname ?? from);
  const to = href.startsWith("/") ? href.split(/[?#]/)[0] : null;
  const types = transitionTypes ?? (to && to !== from ? [directionFor(from, to)] : undefined);
  return <NextLink {...props} transitionTypes={types} />;
}
