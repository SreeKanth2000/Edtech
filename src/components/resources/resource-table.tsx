import { CATEGORY, isCategory } from "@/lib/resources/categories";
import { ResourceRowActions } from "./row-actions";
import { ShareControl, type Share } from "./share-control";
import { TagEditor } from "./tag-editor";
import { levelLabel, tagSummary, type TagOptions } from "@/lib/resources/tag-options";

export type ResourceRow = {
  id: string;
  courseId: string;
  courseTitle?: string;
  chapterId: string | null;
  chapterTitle: string | null;
  title: string;
  kind: string;
  category: string;
  level: string | null;
  /** library: an admin's upload, used by the AI for the course's teachers; private: one teacher's own. */
  scope: string;
  /** Library tags (catalogue ids); a tagged library file reaches every course of its subject. */
  programmeId: string | null;
  boardId: string | null;
  subjectId: string | null;
  unit: string | null;
  /** The book it is or belongs to, and the lesson it covers, when tagged. */
  bookTitle?: string | null;
  lessonId?: string | null;
  sizeBytes: number;
  status: string;
  pagesDone: number;
  pagesTotal: number | null;
  error: string | null;
  uploader: string | null;
  createdAt: Date;
  /** Whether the viewer may replace, re-read or delete it. */
  canEdit: boolean;
  shares: Share[];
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
export function ResourceTable({
  rows,
  showCourse = false,
  showOwner = false,
  tags,
  editTags = false,
  shareCourseId,
}: {
  rows: ResourceRow[];
  showCourse?: boolean;
  /** Label private files with their teacher (admin views). */
  showOwner?: boolean;
  /** Catalogue names for the library tags; with `editTags`, admins can change them. */
  tags?: TagOptions;
  editTags?: boolean;
  /** The course being viewed: listed first, opened, when sharing (a library book may come from another course). */
  shareCourseId?: string;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
      <table className="w-full min-w-[880px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-4 py-3 font-semibold">Title</th>
            {showCourse && <th className="px-4 py-3 font-semibold">Course</th>}
            <th className="px-4 py-3 font-semibold">Uploaded</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 font-semibold">Students</th>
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
                  <p className="mt-1 flex flex-wrap gap-1">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.scope === "private" ? "bg-mint/25 text-ink" : "bg-brand/10 text-brand-strong"}`}
                    >
                      {r.scope === "private" ? (showOwner ? `Private · ${r.uploader ?? "teacher"}` : "My resource") : "Library"}
                    </span>
                    {isCategory(r.category) && r.category !== "other" && (
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${CATEGORY[r.category].cls}`}>{CATEGORY[r.category].label}</span>
                    )}
                    {r.level && <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-semibold text-ink">{levelLabel(r.level)}</span>}
                    {tags && r.scope === "library" && r.subjectId && (
                      <span className="rounded-full bg-accent/30 px-2 py-0.5 text-[11px] font-semibold text-ink" title="Every matching course's teachers get this file">
                        {tagSummary(tags, r)}
                      </span>
                    )}
                    {r.unit && <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-medium text-muted">{r.unit}</span>}
                    {r.bookTitle && r.bookTitle !== r.title && (
                      <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-medium text-muted">Book: {r.bookTitle}</span>
                    )}
                  </p>
                  <p className="text-xs text-muted">
                    {KIND[r.kind] ?? "File"} · {size(r.sizeBytes)} · {r.chapterTitle || "Whole course"}
                    {!showCourse && shareCourseId && r.courseId !== shareCourseId ? ` · from ${r.courseTitle}` : ""}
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
                <td className="px-4 py-3 align-top">
                  <ShareControl
                    courseId={shareCourseId ?? r.courseId}
                    id={r.id}
                    title={r.title}
                    shares={r.shares}
                  />
                </td>
                <td className="px-4 py-3">
                  {editTags && tags && r.scope === "library" && (
                    <div className="mb-1 flex justify-end">
                      <TagEditor
                        id={r.id}
                        title={r.title}
                        courseId={r.courseId}
                        tags={{
                          programmeId: r.programmeId,
                          boardId: r.boardId,
                          subjectId: r.subjectId,
                          level: r.level,
                          unit: r.unit,
                          category: r.category,
                          bookTitle: r.bookTitle ?? null,
                          chapterId: r.chapterId,
                          lessonId: r.lessonId ?? null,
                        }}
                        options={tags}
                      />
                    </div>
                  )}
                  {r.canEdit && <ResourceRowActions courseId={r.courseId} id={r.id} title={r.title} chapterId={r.chapterId} status={r.status} />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
