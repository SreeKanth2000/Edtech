import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BatchManager } from "./batch-manager";

export const metadata: Metadata = { title: "Batches" };

export default async function BatchesPage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const user = await requireRole("teacher");
  const supabase = await createClient();

  const { data: ct } = await supabase
    .from("course_teachers")
    .select("course_id")
    .eq("teacher_id", user.id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!ct) notFound();

  const [{ data: course }, { data: batches }, { data: enrolments }] = await Promise.all([
    supabase.from("courses").select("title").eq("id", courseId).single(),
    supabase.from("batches").select("id, name, batch_members(student_id)").eq("course_id", courseId).order("name"),
    supabase.from("enrolments").select("student_id, student:students(profile:profiles(full_name))").eq("course_id", courseId),
  ]);

  const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);
  const students = (enrolments ?? []).map((e) => {
    const s = one(e.student as { profile: unknown } | { profile: unknown }[] | null);
    const p = one(s?.profile as { full_name: string } | { full_name: string }[] | null);
    return { id: e.student_id as string, name: p?.full_name || "Unnamed student" };
  });

  return (
    <>
      <PageHeader title="Batches" description={`${course?.title ?? ""} · group enrolled students so an assessment can go to one class only`} />
      <BatchManager
        courseId={courseId}
        students={students}
        batches={(batches ?? []).map((b) => ({
          id: b.id as string,
          name: b.name as string,
          members: ((b.batch_members as { student_id: string }[] | null) ?? []).map((m) => m.student_id),
        }))}
      />
    </>
  );
}
