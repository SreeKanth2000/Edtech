import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { CATALOGUE } from "@/lib/content/catalogue";
import { isR2Configured } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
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

type Row = {
  id: string;
  title: string;
  subject: string;
  grade: string;
  kind: "pdf" | "image";
  file_name: string;
  size_bytes: number;
  status: string;
  pages_total: number | null;
  pages_done: number;
  chunk_count: number;
  error: string | null;
  created_at: string;
};

export default async function AdminResources() {
  await requireRole("admin");
  const supabase = await createClient();
  const storageReady = isR2Configured();

  const { data, error } = await supabase
    .from("resources")
    .select("id, title, subject, grade, kind, file_name, size_bytes, status, pages_total, pages_done, chunk_count, error, created_at")
    .order("created_at", { ascending: false });
  const resources = (data ?? []) as Row[];

  return (
    <>
      <PageHeader
        title="Resources"
        description="Textbooks, PDFs and images, stored privately. Text is extracted page by page and split into chunks for later use."
      />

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
        <p className="text-sm text-red-600">Couldn&apos;t load resources. Has the resources SQL been run in Supabase?</p>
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
                        {r.kind === "pdf" ? "PDF" : "Image"} · {size(r.size_bytes)} · {r.file_name}
                      </p>
                    </td>
                    <td className="px-5 py-3 text-muted hidden md:table-cell">
                      {r.subject} · {r.grade}
                    </td>
                    <td className="px-5 py-3">
                      <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${status.style}`}>{status.label}</span>
                      {r.status === "processing" && r.pages_total ? (
                        <p className="mt-1 text-xs text-muted tabular-nums">
                          {r.pages_done} / {r.pages_total} pages
                        </p>
                      ) : null}
                      {r.error && <p className="mt-1 max-w-xs text-xs text-muted">{r.error}</p>}
                    </td>
                    <td className="px-5 py-3 text-muted hidden sm:table-cell tabular-nums">
                      {r.status === "ready" ? `${r.chunk_count} chunks · ${r.pages_total ?? 0} pages` : "—"}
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
