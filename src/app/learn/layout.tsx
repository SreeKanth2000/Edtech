import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/db";
import { releaseDueResults } from "@/lib/data/assessments";
import { studentNavCounts } from "@/lib/data/badges";

export default async function LearnLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("student");
  const db = getDb();
  if (user.role !== "student") return <AppShell user={user}>{children}</AppShell>;
  // Results that fell due since the last hourly run reach the student as soon as they look.
  await releaseDueResults(db);
  return (
    <AppShell user={user} counts={await studentNavCounts(db, user.id)}>
      {children}
    </AppShell>
  );
}
