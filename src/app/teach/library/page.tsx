import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell";
import { isAiConfigured } from "@/lib/ai";
import { requireRole } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { libraryDailyLimit } from "@/lib/teaching/library-limit";
import { AskForm } from "./ask-form";

export const metadata: Metadata = { title: "Ask the library" };

/** Start of today in India time, as an ISO timestamp. */
function startOfIndianDay() {
  const offset = 330 * 60 * 1000; // UTC+5:30
  const day = Math.floor((Date.now() + offset) / 86_400_000) * 86_400_000;
  return new Date(day - offset).toISOString();
}

export default async function LibraryPage() {
  const user = await requireRole("teacher");
  const supabase = await createClient();
  const limit = libraryDailyLimit();

  // Filter options from ready resources (role checked above; the table itself is admin-only).
  const [{ data: resources }, { count: usedToday }] = await Promise.all([
    createAdminClient().from("resources").select("subject, grade").eq("status", "ready"),
    supabase
      .from("library_questions")
      .select("id", { count: "exact", head: true })
      .eq("teacher_id", user.id)
      .gte("created_at", startOfIndianDay()),
  ]);
  const subjects = [...new Set((resources ?? []).map((r) => r.subject as string))].sort();
  const grades = [...new Set((resources ?? []).map((r) => r.grade as string))].sort();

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
