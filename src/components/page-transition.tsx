"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, ViewTransition } from "react";

/**
 * Page transitions for every area (marketing, courses, auth, consent, dashboards).
 *
 * Sits inside each layout's content slot, so the shell around it (header,
 * sidebar, background, 3D stage) persists and only the content changes. It is
 * keyed by pathname: on a link or router navigation React runs a View
 * Transition in which the old page exits and the new one enters, styled by the
 * transition type the link set (components/app-link.tsx picks it from depth):
 * "forward" slides on, "back" slides back, "same" crossfades with a small rise.
 * Untyped navigations (form redirects) crossfade. CSS: globals.css, "Page transitions".
 *
 * Fallbacks, so there is never a hard cut:
 * - browsers without the View Transitions API: the new page gets a CSS
 *   crossfade-and-rise (.page-in);
 * - browser Back/Forward: React deliberately runs these without a view
 *   transition (so scroll and form state restore), so the incoming page gets a
 *   CSS slide in the back direction (.page-in-back) and keeps its scroll.
 */
let popped = false;
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    popped = true;
  });
}

/** True while the current navigation came from the browser's Back/Forward. */
export function isHistoryNavigation() {
  return popped;
}

const subscribe = () => () => {};
const supportsVT = () => "startViewTransition" in document;

const TYPES = { forward: "nav-forward", back: "nav-back", same: "nav-same", default: "nav-same" };

export function PageTransition({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const supported = useSyncExternalStore(subscribe, supportsVT, () => true);
  // The very first page never animates (the loader / hero intro own that).
  const [initial] = useState(path);
  const changed = initial !== path;
  const fallback = changed ? (popped ? "page-in-back" : supported ? undefined : "page-in") : undefined;

  useEffect(() => {
    // Reset after the page (and the scroll restore that reads the flag) settled.
    const id = setTimeout(() => (popped = false), 0);
    return () => clearTimeout(id);
  }, [path]);

  return (
    <ViewTransition key={path} enter={TYPES} exit={TYPES} default="none">
      <div className={fallback}>{children}</div>
    </ViewTransition>
  );
}

