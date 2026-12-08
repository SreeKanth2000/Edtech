import type { AttachmentLink } from "@/lib/doubt-files";

/** The files attached to a doubt, as links that open in a new tab. */
export function DoubtAttachments({ files }: { files?: AttachmentLink[] }) {
  if (!files || files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((f) => (
        <li key={f.id}>
          {f.url ? (
            <a
              href={f.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-xs hover:bg-line/30"
            >
              <span className="font-semibold text-brand-strong">{f.kind}</span>
              <span className="max-w-[14rem] truncate">{f.name}</span>
            </a>
          ) : (
            <span className="inline-flex rounded-lg border border-line px-2.5 py-1 text-xs text-muted">{f.name} (unavailable)</span>
          )}
        </li>
      ))}
    </ul>
  );
}
