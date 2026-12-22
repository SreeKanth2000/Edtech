"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import type { TagOptions } from "@/lib/resources/tag-options";

const sel =
  "rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-medium outline-none transition-[border-color,box-shadow,background-color] duration-[var(--dur-ui)] hover:border-ink/30 focus:border-brand focus:ring-2 focus:ring-brand/20 data-[on=true]:border-brand data-[on=true]:bg-brand/5";

/** Filters the admin library by subject, programme, level and source; kept in the URL. */
export function ResourceFilterBar({ options }: { options: TagOptions }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const levels = [...new Map(options.offerings.flatMap((o) => o.levels).map((l) => [l.key, l])).values()];

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };
  const v = (k: string) => params.get(k) ?? "";
  const any = ["subject", "programme", "level", "scope"].some((k) => params.get(k));

  return (
    <div className={`mb-4 flex flex-wrap items-center gap-2 transition-opacity ${pending ? "opacity-60" : ""}`} role="group" aria-label="Filter resources">
      <select aria-label="Subject" className={sel} data-on={Boolean(v("subject"))} value={v("subject")} onChange={(e) => set("subject", e.target.value)}>
        <option value="">All subjects</option>
        {options.subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <select aria-label="Programme" className={sel} data-on={Boolean(v("programme"))} value={v("programme")} onChange={(e) => set("programme", e.target.value)}>
        <option value="">All programmes</option>
        {options.programmes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <select aria-label="Level" className={sel} data-on={Boolean(v("level"))} value={v("level")} onChange={(e) => set("level", e.target.value)}>
        <option value="">All levels</option>
        {levels.map((l) => (
          <option key={l.key} value={l.key}>
            {l.label}
          </option>
        ))}
      </select>
      <select aria-label="Source" className={sel} data-on={Boolean(v("scope"))} value={v("scope")} onChange={(e) => set("scope", e.target.value)}>
        <option value="">Library and private</option>
        <option value="library">Library only</option>
        <option value="private">Teachers&rsquo; private files</option>
      </select>
      {any && (
        <button
          type="button"
          className="pop-in rounded-full px-3 py-1.5 text-sm font-semibold text-muted transition-colors hover:bg-line hover:text-ink"
          onClick={() => {
            const next = new URLSearchParams(params);
            for (const k of ["subject", "programme", "level", "scope"]) next.delete(k);
            start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
          }}
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
