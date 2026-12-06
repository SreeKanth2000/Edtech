"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string };

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  // The first item is the area's root (e.g. /learn): exact match only.
  const isActive = (href: string, i: number) => (i === 0 ? path === href : path.startsWith(href));

  return (
    <nav aria-label="Main" className="overflow-x-auto px-3 pb-3 lg:px-3 lg:pb-0">
      <ul className="flex gap-1 lg:flex-col">
        {items.map((item, i) => (
          <li key={item.href} className="flex-none">
            <Link
              href={item.href}
              aria-current={isActive(item.href, i) ? "page" : undefined}
              className={`flex min-h-11 items-center rounded-xl px-3 text-sm font-medium whitespace-nowrap transition ${
                isActive(item.href, i) ? "bg-brand/10 text-brand-strong" : "text-muted hover:bg-line/40 hover:text-ink"
              }`}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
