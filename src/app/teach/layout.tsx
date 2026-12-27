import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/db";
import { teacherNavCounts } from "@/lib/data/badges";

export default async function TeachLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("teacher");
  const counts = user.role === "teacher" ? await teacherNavCounts(getDb(), user.id) : undefined;
  return (
    <AppShell user={user} counts={counts}>
      {children}
    </AppShell>
  );
}
