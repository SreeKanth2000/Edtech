import type { Metadata } from "next";
import Link from "@/components/app-link";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { desc } from "drizzle-orm";
import { getDb, t } from "@/db";
import { CreateCourseForm } from "./create-course-form";
import { getCatalogue } from "@/lib/programmes";
import { courseContext } from "@/lib/course-label";
import { statusLabel } from "@/lib/labels";

export const metadata: Metadata = { title: "Courses" };

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-zinc-100 text-zinc-600",
  review: "bg-amber-100 text-amber-700",
  published: "bg-brand/10 text-brand-strong",
  archived: "bg-zinc-100 text-zinc-400",
};

export default async function AdminCourses() {
  await requireRole("admin");
  const db = await getDb();

  const courses = await db
    .select({ id: t.courses.id, title: t.courses.title, offeringId: t.courses.offeringId, level: t.courses.level, pricePaise: t.courses.pricePaise, status: t.courses.status })
    .from(t.courses)
    .orderBy(desc(t.courses.createdAt));
  const cat = await getCatalogue();

  return (
    <>
      <PageHeader title="Courses" description={`${courses.length} total`} />

      <div className="mb-8 rounded-2xl border border-line bg-surface p-6">
        <h2 className="mb-4 font-semibold">Create course</h2>
        <CreateCourseForm />
      </div>

      <div className="rounded-2xl border border-line bg-surface overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-line/30">
            <tr>
              <th className="px-5 py-3 text-left font-semibold">Title</th>
              <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Subject page</th>
              <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Price</th>
              <th className="px-5 py-3 text-left font-semibold">Status</th>
              <th className="px-5 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {courses.map((c) => (
              <tr key={c.id} className="hover:bg-line/20">
                <td className="px-5 py-3 font-medium">
                  <Link href={`/admin/courses/${c.id}`} className="hover:underline">{c.title}</Link>
                </td>
                <td className="px-5 py-3 text-muted hidden sm:table-cell">{courseContext(cat, c) || "Not linked to a subject page"}</td>
                <td className="px-5 py-3 text-muted hidden md:table-cell">
                  {c.pricePaise > 0 ? `₹${(c.pricePaise / 100).toFixed(0)}` : "Free"}
                </td>
                <td className="px-5 py-3">
                  <span className={`text-xs font-semibold rounded-full px-2.5 py-0.5 ${STATUS_STYLES[c.status] ?? ""}`}>
                    {statusLabel(c.status)}
                  </span>
                </td>
                <td className="px-5 py-3 text-right">
                  <Link href={`/admin/courses/${c.id}`} className="text-xs text-brand-strong hover:underline">
                    Edit
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
