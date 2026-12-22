import { ResourceRowActions } from "./row-actions";

export type ResourceRow = {
  id: string;
  courseId: string;
  courseTitle?: string;
  chapterId: string | null;
  chapterTitle: string | null;
  title: string;
  kind: string;
  sizeBytes: number;
  status: string;
  pagesDone: number;
  pagesTotal: number | null;
  error: string | null;
  uploader: string | null;
  createdAt: Date;
};

const STATUS: Record<string, { label: string; cls: string }> = {
  uploading: { label: "Uploading", cls: "bg-line text-muted" },
  pending: { label: "Waiting", cls: "bg-amber-100 text-amber-800" },
  processing: { label: "Reading", cls: "bg-amber-100 text-amber-800" },
  ready: { label: "Indexed", cls: "bg-success/10 text-success" },
  no_text: { label: "No text found", cls: "bg-danger/10 text-danger" },
  failed: { label: "Failed", cls: "bg-danger/10 text-danger" },
};

const KIND: Record<string, string> = { pdf: "PDF", docx: "Word", pptx: "PowerPoint", txt: "Text" };

const size = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** The resource list, shared by the teacher's course page and the admin's all-courses view. */
export function ResourceTable({ rows, showCourse = false }: { rows: ResourceRow[]; showCourse?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-4 py-3 font-semibold">Title</th>
            {showCourse && <th className="px-4 py-3 font-semibold">Course</th>}
            <th className="px-4 py-3 font-semibold">Uploaded</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const s = STATUS[r.status] ?? STATUS.pending;
            return (
              <tr key={r.id} className="rise-in border-b transition-colors hover:bg-line/20 border-line last:border-0" style={{ "--i": Math.min(i, 12) } as React.CSSProperties}>
                <td className="px-4 py-3">
                  <p className="font-medium">{r.title}</p>
                  <p className="text-xs text-muted">
                    {KIND[r.kind] ?? r.kind} · {size(r.sizeBytes)}
                    {r.chapterTitle ? ` · ${r.chapterTitle}` : ""}
                  </p>
                </td>
                {showCourse && <td className="px-4 py-3 text-muted">{r.courseTitle}</td>}
                <td className="px-4 py-3 text-muted">
                  <p>{date(r.createdAt)}</p>
                  {r.uploader && <p className="text-xs">{r.uploader}</p>}
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cls}`}>
                    {s.label}
                    {r.status === "processing" && r.pagesTotal ? ` ${r.pagesDone}/${r.pagesTotal}` : ""}
                    {r.status === "ready" && r.pagesTotal ? ` · ${r.pagesTotal} ${r.kind === "pptx" ? "slide" : r.kind === "pdf" ? "page" : "section"}${r.pagesTotal === 1 ? "" : "s"}` : ""}
                  </span>
                  {r.error && <p className="mt-1 max-w-xs text-xs text-danger">{r.error}</p>}
                </td>
                <td className="px-4 py-3">
                  <ResourceRowActions courseId={r.courseId} id={r.id} title={r.title} chapterId={r.chapterId} status={r.status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
