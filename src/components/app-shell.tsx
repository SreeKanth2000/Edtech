import { ViewTransition } from "react";
import Link from "@/components/app-link";
import { CountUp } from "./dashboard-motion";
import { Owl } from "./form-controls";
import { Logo } from "./marketing/logo";
import { TimeZoneProvider } from "./time-zone";
import { viewerTimeZone } from "@/lib/viewer-tz";
import type { CurrentUser, Role } from "@/lib/auth";
import { signOut } from "@/app/(auth)/actions";
import { NavLinks, type NavItem } from "./nav-links";
import { PageTransition } from "./page-transition";

const NAV: Record<Role, NavItem[]> = {
  student: [
    { href: "/learn", label: "Dashboard" },
    { href: "/learn/assignments", label: "Assignments" },
    { href: "/learn/doubts", label: "Doubts" },
    { href: "/arena", label: "Brain Arena" },
    { href: "/learn/profile", label: "Profile" },
  ],
  teacher: [
    { href: "/teach", label: "Dashboard" },
    { href: "/teach/courses", label: "My courses" },
    { href: "/teach/students", label: "Enrolled students" },
    { href: "/teach/tests", label: "Tests/Assessments" },
    { href: "/teach/grading", label: "Grading queue" },
    { href: "/teach/doubts", label: "Doubts" },
    { href: "/teach/profile", label: "Profile" },
  ],
  admin: [
    { href: "/admin", label: "Overview" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/teachers", label: "Teachers" },
    { href: "/admin/courses", label: "Courses" },
    { href: "/admin/orders", label: "Orders" },
    { href: "/admin/coupons", label: "Coupons" },
    { href: "/admin/resources", label: "Resources" },
    { href: "/admin/question-bank", label: "Question bank" },
    { href: "/admin/ai-usage", label: "AI usage" },
    { href: "/admin/reviews", label: "Reviews" },
  ],
};

const ROLE_LABEL: Record<Role, string> = { student: "Student", teacher: "Teacher", admin: "Admin" };

export async function AppShell({ user, counts, children }: { user: CurrentUser; counts?: Record<string, number>; children: React.ReactNode }) {
  const tz = await viewerTimeZone();
  const items = NAV[user.role].map((i) => ({ ...i, count: counts?.[i.href] }));
  return (
    <div className="relative isolate min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* The soft colour field the glass surfaces float over; drifts a few pixels with the pointer. */}
      <div aria-hidden className="app-backdrop">
        <span data-depth="6" className="app-blob app-blob-1" />
        <span data-depth="4" className="app-blob app-blob-2" />
        <span data-depth="3" className="app-blob app-blob-3" />
      </div>
      <aside className="app-sidebar glass-panel border-b border-line [view-transition-name:app-sidebar] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 px-5 py-4 lg:block lg:shrink-0 lg:space-y-1 lg:py-6">
          <Link href={items[0].href} className="group block w-fit rounded-lg [&_.font-display]:text-xl">
            <Logo />
          </Link>
          <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand-strong lg:inline-block">
            {ROLE_LABEL[user.role]}
          </span>
        </div>
        <NavLinks items={items} />
        <div className="hidden px-5 pt-4 pb-6 lg:block lg:shrink-0 lg:border-t lg:border-line">
          <p className="truncate text-sm font-medium">{user.fullName}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
          <form action={signOut} className="mt-3">
            <button className="text-sm font-semibold text-muted hover:text-ink">Log out</button>
          </form>
        </div>
      </aside>
      <main className="app-main px-5 py-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl">
          <PageTransition>
            <TimeZoneProvider tz={tz}>{children}</TimeZoneProvider>
          </PageTransition>
        </div>
        <form action={signOut} className="mt-12 lg:hidden">
          <button className="text-sm font-semibold text-muted hover:text-ink">Log out</button>
        </form>
      </main>
    </div>
  );
}

/**
 * Page title. Pass morph (a name shared with the card that links here) and the
 * card title flies into this heading during the page transition.
 */
export function PageHeader({ title, description, morph }: { title: string; description?: string; morph?: string }) {
  const h1 = <h1 className="w-fit font-display text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>;
  return (
    <header className="mb-8 space-y-1">
      {morph ? (
        <ViewTransition name={morph} share="morph" default="none">
          {h1}
        </ViewTransition>
      ) : (
        h1
      )}
      {description && <p className="text-muted">{description}</p>}
    </header>
  );
}

/**
 * A headline number. Numbers count up as the card rises in; pass index to
 * stagger a row of cards. An optional visual (a ProgressRing) sits on the right.
 */
export function StatCard({
  label,
  value,
  note,
  index = 0,
  visual,
}: {
  label: string;
  value: string | number;
  note?: string;
  index?: number;
  visual?: React.ReactNode;
}) {
  return (
    <div className="lift rise-in flex items-center gap-4 rounded-2xl border border-line bg-surface p-5" style={{ "--i": index } as React.CSSProperties}>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted">{label}</p>
        <p className="mt-1 font-display text-3xl font-semibold">
          {typeof value === "number" ? <CountUp value={value} delay={150 + index * 60} /> : value}
        </p>
        {note && <p className="mt-1 text-xs text-muted">{note}</p>}
      </div>
      {visual}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rise-in rounded-2xl border border-dashed border-line bg-surface px-6 py-10 text-center">
      <Owl className="mx-auto mb-3 w-20" />
      <p className="font-display text-xl font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
