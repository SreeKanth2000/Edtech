import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export default async function TeachLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole("teacher");
  return <AppShell user={user}>{children}</AppShell>;
}
