import Link from "@/components/app-link";
import type { NotCovered } from "./actions";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Shown when the course's resources don't cover a request: what was looked
 * for and where, why nothing was made up, and the quickest ways forward.
 * Not an error: the assistant did its job by refusing to guess.
 */
export function NotCoveredCard({
  courseId,
  miss,
  onWholeCourse,
}: {
  courseId: string;
  miss: NotCovered;
  /** Clears the chapter, when one narrowed the search. */
  onWholeCourse?: () => void;
}) {
  const { library, mine } = miss.searched;
  const where = [library ? plural(library, "library book") : "", mine ? `${plural(mine, "file")} of yours` : ""].filter(Boolean).join(" and ") || "your resources";
  const query = miss.query.trim();

  return (
    <section role="status" aria-live="polite" className="pop-in overflow-hidden rounded-2xl border border-accent/60 bg-accent/10">
      <div className="flex gap-4 p-4 sm:p-5">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/50 text-ink">
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m20 20-4.6-4.6" />
            <path d="M8.6 8.7a2 2 0 1 1 2.6 1.9c-.5.2-.7.6-.7 1.1" />
            <path d="M10.5 13.6h.01" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-lg font-semibold leading-snug">
            {query ? (
              <>
                Nothing on <span className="break-words">“{query.length > 80 ? `${query.slice(0, 77)}…` : query}”</span> yet
              </>
            ) : (
              "Nothing to work from yet"
            )}
          </h3>
          <p className="mt-1 text-sm text-muted">
            Searched {where}
            {miss.chapter ? ` in ${miss.chapter}` : ""}. The assistant only uses your course material, so it didn&rsquo;t guess.
          </p>
          {miss.missing && (
            <p className="mt-3 rounded-xl bg-surface/80 px-3 py-2 text-sm">
              <span className="font-semibold">What was missing: </span>
              {miss.missing}
            </p>
          )}

          <ul className="mt-4 space-y-1.5 text-sm">
            <li className="flex gap-2">
              <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-ink/40" />
              Try the textbook&rsquo;s wording, for example a full term rather than an abbreviation, and check the spelling.
            </li>
            {miss.chapter && (
              <li className="flex gap-2">
                <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-ink/40" />
                It may be in another chapter: search the whole course instead.
              </li>
            )}
            <li className="flex gap-2">
              <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-ink/40" />
              Upload your own notes on it to My resources; once read, the assistant can use them.
            </li>
          </ul>

          <div className="mt-4 flex flex-wrap gap-2">
            {query && (
              <Link
                href={`/teach/courses/${courseId}/resources?q=${encodeURIComponent(query.slice(0, 200))}`}
                className="rounded-xl bg-ink px-3.5 py-2 text-sm font-semibold text-surface transition-[background-color,scale] duration-[var(--dur-ui)] ease-out hover:bg-ink/85 active:scale-[0.97]"
              >
                Search the resources
              </Link>
            )}
            {miss.chapter && onWholeCourse && (
              <button
                type="button"
                onClick={onWholeCourse}
                className="rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold transition-[background-color,scale] duration-[var(--dur-ui)] ease-out hover:bg-line active:scale-[0.97]"
              >
                Use the whole course
              </button>
            )}
            <Link
              href={`/teach/courses/${courseId}/resources#mine`}
              className="rounded-xl bg-surface px-3.5 py-2 text-sm font-semibold transition-[background-color,scale] duration-[var(--dur-ui)] ease-out hover:bg-line active:scale-[0.97]"
            >
              Upload to My resources
            </Link>
          </div>
          {!miss.usedRequest && miss.ai !== false && <p className="mt-3 text-xs text-muted">This didn&rsquo;t use any of your AI requests.</p>}
        </div>
      </div>
    </section>
  );
}
