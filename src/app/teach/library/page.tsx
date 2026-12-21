import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { isAiConfigured } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { and, count, eq, gte } from "drizzle-orm";
import { getDb, t } from "@/db";
import { startOfIndianDay } from "@/lib/data/library";
import { libraryDailyLimit } from "@/lib/teaching/library-limit";
import { AskForm } from "./ask-form";

export const metadata: Metadata = { title: "Ask the library" };

export default async function LibraryPage() {
  const user = await requireRole("teacher");
  const db = await getDb();
  const limit = libraryDailyLimit();

  // Filter options from ready resources (role checked above).
  const [resources, [{ n: usedToday }]] = await Promise.all([
    db
      .selectDistinct({ subject: t.resources.subject, grade: t.resources.grade })
      .from(t.resources)
      .where(eq(t.resources.status, "ready")),
    db
      .select({ n: count() })
      .from(t.libraryQuestions)
      .where(and(eq(t.libraryQuestions.teacherId, user.id), gte(t.libraryQuestions.createdAt, startOfIndianDay()))),
  ]);
  const subjects = [...new Set(resources.map((r) => r.subject))].sort();
  const grades = [...new Set(resources.map((r) => r.grade))].sort();

  return (
    <>
      <PageHeader
        title="Ask the library"
        description="Answers come only from the uploaded textbooks and resources, with the title and page for every point."
      />
      <AskForm
        subjects={subjects}
        grades={grades}
        aiReady={isAiConfigured()}
        hasResources={(resources ?? []).length > 0}
        remaining={Math.max(0, limit - (usedToday ?? 0))}
        limit={limit}
      />
    </>
  );
}
