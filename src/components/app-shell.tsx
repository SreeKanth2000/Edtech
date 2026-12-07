import Link from "next/link";
import { brand } from "@/config/brand";
import type { CurrentUser, Role } from "@/lib/auth";
import { signOut } from "@/app/(auth)/actions";
import { NavLinks, type NavItem } from "./nav-links";

const NAV: Record<Role, NavItem[]> = {
  student: [
    { href: "/learn", label: "Dashboard" },
    { href: "/learn/courses", label: "My courses" },
    { href: "/learn/assignments", label: "Assignments" },
    { href: "/learn/grades", label: "Grades" },
    { href: "/learn/doubts", label: "Doubts" },
    { href: "/learn/profile", label: "Profile" },
  ],
  teacher: [
    { href: "/teach", label: "Dashboard" },
    { href: "/teach/courses", label: "My courses" },
    { href: "/teach/grading", label: "Grading queue" },
    { href: "/teach/students", label: "Students" },
    { href: "/teach/library", label: "Ask the library" },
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
  ],
};

const ROLE_LABEL: Record<Role, string> = { student: "Student", teacher: "Teacher", admin: "Admin" };

export function AppShell({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  const items = NAV[user.role];
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 px-5 py-4 lg:block lg:space-y-1 lg:py-6">
          <Link href={items[0].href} className="text-xl font-bold tracking-tight text-brand-strong">
            {brand.name}
          </Link>
          <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-xs font-semibold text-brand-strong lg:inline-block">
            {ROLE_LABEL[user.role]}
          </span>
        </div>
        <NavLinks items={items} />
        <div className="hidden px-5 pb-6 lg:absolute lg:bottom-0 lg:block lg:w-full">
          <p className="truncate text-sm font-medium">{user.fullName}</p>
          <p className="truncate text-xs text-muted">{user.email}</p>
          <form action={signOut} className="mt-3">
            <button className="text-sm font-semibold text-muted hover:text-ink">Log out</button>
          </form>
        </div>
      </aside>
      <main className="px-5 py-8 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-6xl">{children}</div>
        <form action={signOut} className="mt-12 lg:hidden">
          <button className="text-sm font-semibold text-muted hover:text-ink">Log out</button>
        </form>
      </main>
    </div>
  );
}

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-8 space-y-1">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {description && <p className="text-muted">{description}</p>}
    </header>
  );
}

export function StatCard({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
