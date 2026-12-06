import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export default async function LearnLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("student");
  return <AppShell user={user}>{children}</AppShell>;
}
