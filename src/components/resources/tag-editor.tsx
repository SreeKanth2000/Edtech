"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateLibraryTags } from "@/lib/resources/actions";
import type { TagOptions } from "@/lib/resources/tag-options";

const btn =
  "rounded-lg px-2.5 py-1 text-xs font-semibold transition-[background-color,color,scale] duration-[var(--dur-ui)] ease-out active:scale-95 disabled:opacity-50";
const field = "w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm outline-none transition-[border-color,box-shadow] duration-[var(--dur-ui)] focus:border-brand focus:ring-2 focus:ring-brand/20";

type Tags = { programmeId: string | null; boardId: string | null; subjectId: string | null; level: string | null; unit: string | null };

/**
 * Admin-only: tag a library file with programme, board, subject, level and
 * unit. With a subject it reaches every matching course's teachers.
 */
export function TagEditor({ id, title, tags, options }: { id: string; title: string; tags: Tags; options: TagOptions }) {
  const router = useRouter();
  const panelId = useId();
  const listId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [v, setV] = useState<Tags>(tags);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !panelRef.current?.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  // Only offer what the catalogue has for the chosen subject (and programme/board).
  const matches = useMemo(
    () =>
      options.offerings.filter(
        (o) => (!v.subjectId || o.subjectId === v.subjectId) && (!v.programmeId || o.programmeId === v.programmeId) && (!v.boardId || o.boardId === v.boardId),
      ),
    [options.offerings, v.subjectId, v.programmeId, v.boardId],
  );
  const levels = [...new Map(matches.flatMap((o) => o.levels).map((l) => [l.key, l])).values()];
  const topics = [...new Set(matches.flatMap((o) => o.topics))];
  const set = (k: keyof Tags) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV((p) => ({ ...p, [k]: e.target.value || null }));

  const save = () =>
    start(async () => {
      setError("");
      const res = await updateLibraryTags(id, v);
      if (!res.ok) return setError(res.error);
      setOpen(false);
      router.refresh();
    });

  return (
    <div>
      <button
        type="button"
        className={`${btn} text-muted hover:bg-line hover:text-ink`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setV(tags);
          setError("");
          setOpen((o) => !o);
        }}
      >
        Edit tags
      </button>
      {open && (
        <div ref={panelRef} id={panelId} role="dialog" aria-label={`Tags for ${title}`} className="pop-in mt-2 w-72 origin-top rounded-2xl border border-line bg-surface p-3 text-left shadow-md">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Library tags</p>
          <div className="grid gap-2">
            <label className="text-xs font-semibold text-muted">
              Subject
              <select className={`${field} mt-1`} value={v.subjectId ?? ""} onChange={set("subjectId")}>
                <option value="">None (this course only)</option>
                {options.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-semibold text-muted">
                Programme
                <select className={`${field} mt-1`} value={v.programmeId ?? ""} onChange={set("programmeId")} disabled={!v.subjectId}>
                  <option value="">Any</option>
                  {options.programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-semibold text-muted">
                Board
                <select className={`${field} mt-1`} value={v.boardId ?? ""} onChange={set("boardId")} disabled={!v.subjectId}>
                  <option value="">Any</option>
                  {options.boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="text-xs font-semibold text-muted">
              Level
              <select className={`${field} mt-1`} value={v.level ?? ""} onChange={set("level")} disabled={!v.subjectId}>
                <option value="">All levels</option>
                {levels.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
                {v.level && !levels.some((l) => l.key === v.level) && <option value={v.level}>{v.level}</option>}
              </select>
            </label>
            <label className="text-xs font-semibold text-muted">
              Unit or chapter
              <input className={`${field} mt-1`} list={listId} value={v.unit ?? ""} onChange={set("unit")} placeholder="Whole subject" maxLength={120} />
              <datalist id={listId}>
                {topics.map((tp) => (
                  <option key={tp} value={tp} />
                ))}
              </datalist>
            </label>
          </div>
          <p className="mt-2 text-xs text-muted">
            {v.subjectId ? "Every matching course's teachers and AI assistant get this file." : "Without a subject, only this file's own course uses it."}
          </p>
          {error && <p role="alert" className="pop-in mt-2 text-xs text-danger">{error}</p>}
          <div className="mt-2 flex justify-end gap-1">
            <button type="button" className={`${btn} text-muted hover:bg-line hover:text-ink`} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className={`${btn} bg-brand-strong text-brand-ink hover:bg-brand`} disabled={pending} onClick={save}>
              {pending ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
