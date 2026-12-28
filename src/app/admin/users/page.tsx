import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { desc, eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { RoleSelect } from "./role-select";
import { When } from "@/components/when";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsers() {
  await requireRole("admin");
  const db = await getDb();

  const rows = await db
    .select({ id: t.profiles.id, fullName: t.profiles.fullName, role: t.profiles.role, createdAt: t.profiles.createdAt, email: t.user.email })
    .from(t.profiles)
    .innerJoin(t.user, eq(t.user.id, t.profiles.id))
    .orderBy(desc(t.profiles.createdAt));
  const profiles = rows.map((p) => ({ ...p, email: p.email.endsWith("@phone.invalid") ? null : p.email }));

  return (
    <>
      <PageHeader title="Users" description={`${profiles.length} total`} />
      <div className="rounded-2xl border border-line bg-surface overflow-hidden">
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-line/30">
            <tr>
              <th className="px-5 py-3 text-left font-semibold">Name</th>
              <th className="px-5 py-3 text-left font-semibold hidden sm:table-cell">Email</th>
              <th className="px-5 py-3 text-left font-semibold">Role</th>
              <th className="px-5 py-3 text-left font-semibold hidden md:table-cell">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {profiles.map((p) => (
              <tr key={p.id} className="hover:bg-line/20">
                <td className="px-5 py-3 font-medium">{p.fullName || "—"}</td>
                <td className="px-5 py-3 text-muted hidden sm:table-cell">{p.email ?? "—"}</td>
                <td className="px-5 py-3">
                  <RoleSelect userId={p.id} current={p.role} />
                </td>
                <td className="px-5 py-3 text-muted hidden md:table-cell">
                  <When date={p.createdAt} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
