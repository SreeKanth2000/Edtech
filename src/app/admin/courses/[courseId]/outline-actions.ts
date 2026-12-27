"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/db";
import { previewOutline, saveOutline, type OutlinePreview } from "@/lib/outline/import";
import type { Outline } from "@/lib/outline/parse";

/** Reads the latest textbook's contents into a preview (nothing is saved yet). */
export async function readOutline(courseId: string, useAi: boolean): Promise<OutlinePreview> {
  try {
    const user = await requireRole("admin");
    return await previewOutline(getDb(), courseId, user.id, useAi);
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Saves the previewed outline: adds missing chapters and lessons, keeps everything already there. */
export async function applyOutline(
  courseId: string,
  preview: { book: { id: string; title: string }; method: "contents" | "ai"; outline: Outline },
): Promise<{ ok: true; chaptersAdded: number; lessonsAdded: number } | { ok: false; error: string }> {
  try {
    const user = await requireRole("admin");
    const outline: Outline = {
      chapters: (preview.outline?.chapters ?? []).slice(0, 40).map((c) => ({
        title: String(c.title ?? "").slice(0, 200),
        lessons: (Array.isArray(c.lessons) ? c.lessons : []).slice(0, 40).map((l) => String(l).slice(0, 200)),
      })),
    };
    if (!outline.chapters.length) return { ok: false, error: "Nothing to save." };
    const res = await saveOutline(getDb(), courseId, outline, {
      resourceId: preview.book?.id ?? null,
      bookTitle: preview.book?.title ?? "Textbook",
      method: preview.method === "ai" ? "ai" : "contents",
      ranBy: user.id,
    });
    revalidatePath(`/admin/courses/${courseId}`);
    revalidatePath("/learn", "layout");
    revalidatePath("/teach", "layout");
    return { ok: true, ...res };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
