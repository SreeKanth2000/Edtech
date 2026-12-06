import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { RoleSelect } from "./role-select";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsers() {
  await requireRole("admin");
  const supabase = await createClient();

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, role, created_at")
    .order("created_at", { ascending: false });
  const { data: emailRows } = await supabase.rpc("user_emails", { ids: (profiles ?? []).map((p) => p.id) });
  const emails = new Map((emailRows as { id: string; email: string }[] | null ?? []).map((r) => [r.id, r.email]));

  return (
    <>
      <PageHeader title="Users" description={`${profiles?.length ?? 0} total`} />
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
            {(profiles ?? []).map((p) => (
              <tr key={p.id} className="hover:bg-line/20">
                <td className="px-5 py-3 font-medium">{p.full_name ?? "—"}</td>
                <td className="px-5 py-3 text-muted hidden sm:table-cell">{emails.get(p.id) ?? "—"}</td>
                <td className="px-5 py-3">
                  <RoleSelect userId={p.id} current={p.role as string} />
                </td>
                <td className="px-5 py-3 text-muted hidden md:table-cell">
                  {new Date(p.created_at).toLocaleDateString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
