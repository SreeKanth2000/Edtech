import Link from "@/components/app-link";
import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { CATALOGUE } from "@/lib/content/catalogue";
import { isR2Configured } from "@/lib/r2";
import { desc } from "drizzle-orm";
import { getDb, t } from "@/db";
import { ResourceActions } from "./resource-actions";
import { UploadForm } from "./upload-form";

export const metadata: Metadata = { title: "Resources" };

const STATUS: Record<string, { label: string; style: string }> = {
  uploading: { label: "uploading", style: "bg-zinc-100 text-zinc-600" },
  pending: { label: "waiting", style: "bg-amber-100 text-amber-700" },
  processing: { label: "processing", style: "bg-amber-100 text-amber-700" },
  ready: { label: "ready", style: "bg-brand/10 text-brand-strong" },
  no_text: { label: "no text", style: "bg-zinc-100 text-zinc-600" },
  failed: { label: "failed", style: "bg-red-50 text-red-600" },
};

const size = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default async function AdminResources() {
  await requireRole("admin");
  const db = await getDb();
  const storageReady = isR2Configured();

  let resources: (typeof t.resources.$inferSelect)[] = [];
  let error = false;
  try {
    resources = await db.select().from(t.resources).orderBy(desc(t.resources.createdAt));
  } catch (err) {
    console.error(err);
    error = true;
  }

  return (
    <>
      <PageHeader
        title="Resources"
        description="Textbooks, PDFs and images, stored privately. Text is extracted page by page and split into chunks for later use."
      />
      <p className="-mt-4 mb-6 text-sm">
        <Link href="/admin/resources/courses" className="font-semibold text-brand-strong hover:underline">
          Course resources for the AI assistant →
        </Link>
      </p>

      <div className="mb-8 rounded-2xl border border-line bg-surface p-6">
        <h2 className="mb-4 font-semibold">Upload</h2>
        {!storageReady && (
          <p className="mb-4 text-sm text-muted">
            File storage isn&apos;t set up yet. Add the R2 environment variables (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
            R2_SECRET_ACCESS_KEY, R2_BUCKET) to enable uploads.
          </p>
        )}
        <UploadForm gradeOptions={CATALOGUE.map((q) => q.name)} storageReady={storageReady} />
      </div>

      {error ? (
        <p className="text-sm text-red-600">Couldn&apos;t load resources. Please refresh the page.</p>
      ) : resources.length === 0 ? (
        <EmptyState title="No resources yet" body="Upload a textbook, PDF or image above." />
      ) : (
        <div className="rounded-2xl border border-line bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-line/30">
              <tr>
                <th className="px-5 py-3 text-left font-semibold">Title</th>
                <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Subject · Grade</th>
                <th className="px-5 py-3 text-left font-semibold">Status</th>
                <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Text</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {resources.map((r) => {
                const status = STATUS[r.status] ?? { label: r.status, style: "" };
                return (
                  <tr key={r.id} className="align-top hover:bg-line/20">
                    <td className="px-5 py-3">
                      <p className="font-medium">{r.title}</p>
                      <p className="text-xs text-muted">
                        {r.kind === "pdf" ? "PDF" : "Image"} · {size(r.sizeBytes)} · {r.fileName}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-muted hidden md:table-cell">
                      {r.subject} · {r.grade}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${status.style}`}>{status.label}</span>
                      {r.status === "processing" && r.pagesTotal ? (
                        <p className="mt-1 text-xs text-muted tabular-nums">
                          {r.pagesDone} / {r.pagesTotal} pages
                        </p>
                      ) : null}
                      {r.error && <p className="mt-1 max-w-xs text-xs text-muted">{r.error}</p>}
                    </td>
                    <td className="px-5 py-3 text-muted hidden sm:table-cell tabular-nums">
                      {r.status === "ready" ? `${r.chunkCount} chunks · ${r.pagesTotal ?? 0} pages` : "—"}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <ResourceActions id={r.id} status={r.status} title={r.title} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
