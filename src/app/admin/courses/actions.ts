"use server";

import { revalidatePath } from "next/cache";
import { bumpPublicCache } from "@/lib/public-cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { eq } from "drizzle-orm";
import { getDb, t } from "@/db";
import { QUALIFICATIONS } from "./qualifications";
import { getCatalogue } from "@/lib/programmes";
import { renameCourseBatches } from "@/lib/data/batches";

export type CourseFormState = { error?: string; message?: string } | null;

const detailsSchema = z.object({
  title: z.string().trim().min(2, "Enter a title").max(200, "Title is too long"),
  summary: z.string().trim().max(300, "Keep the summary under 300 characters"),
  description: z.string().trim().max(5000, "Keep the description under 5,000 characters"),
  qualificationId: z.union([z.enum(QUALIFICATIONS.map((q) => q.id) as [string, ...string[]]), z.literal("")]),
  /** "<offeringId>|<levelKey>": which public subject page's Enrol button leads here; "" for none. */
  listing: z.string().max(200).optional().default(""),
  price: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{1,6}$/.test(v), "Price must be a whole number of rupees (or blank for free)"),
});

/** Fresh admin, app and public pages after a change; visitors see it at the edge too. */
async function revalidateCourse(courseId: string) {
  await bumpPublicCache(getDb());
  revalidatePath("/admin/courses");
  revalidatePath(`/admin/courses/${courseId}`);
  revalidatePath("/learn", "layout");
  revalidatePath("/teach", "layout");
  revalidatePath("/");
}

/** Admin only: edits a course's title, summary, description, qualification and price. */
export async function updateCourseDetails(courseId: string, _: CourseFormState, form: FormData): Promise<CourseFormState> {
  try {
    await requireRole("admin");
    const parsed = detailsSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) return { error: parsed.error.issues[0].message };
    const d = parsed.data;
    let offeringId: string | null = null;
    let level: string | null = null;
    if (d.listing) {
      const [o, l] = d.listing.split("|");
      const offering = (await getCatalogue()).offerings.find((x) => x.id === o);
      if (!offering || !offering.levels.some((x) => x.key === l)) return { error: "Choose a subject page from the list." };
      offeringId = o;
      level = l;
    }

    try {
      await getDb()
        .update(t.courses)
        .set({
          title: d.title,
          summary: d.summary,
          description: d.description,
          qualificationId: d.qualificationId || null,
          offeringId,
          level,
          pricePaise: d.price === "" ? 0 : Number(d.price) * 100,
        })
        .where(eq(t.courses.id, courseId));
      // Batch names are built from the course's subject, level and title.
      await renameCourseBatches(getDb(), courseId);
    } catch (error) {
      console.error(error);
      return { error: "Couldn't save the course. Please try again." };
    }
    await revalidateCourse(courseId);
    return { message: "Course details saved." };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { error: "Something went wrong. Please try again." };
  }
}

/** Admin only: publishes a course (students can see it) or moves it back to draft. */
export async function setCourseStatus(courseId: string, status: "published" | "draft"): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireRole("admin");
    if (status !== "published" && status !== "draft") return { ok: false, error: "Unknown status." };
    await getDb().update(t.courses).set({ status }).where(eq(t.courses.id, courseId));
    await revalidateCourse(courseId);
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

/** Admin only: creates a draft course. */
export async function createCourse(input: { title: string; slug: string; qualificationId: string; priceRupees: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireRole("admin");
    const title = input.title.trim();
    const slug = input.slug.trim();
    if (title.length < 2 || title.length > 200) return { ok: false, error: "Enter a title." };
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return { ok: false, error: "The URL slug can use lowercase letters, numbers and hyphens." };
    if (input.qualificationId && !QUALIFICATIONS.some((q) => q.id === input.qualificationId)) return { ok: false, error: "Choose a qualification." };
    const price = input.priceRupees.trim() === "" ? 0 : Math.max(0, parseInt(input.priceRupees, 10) || 0);
    const db = getDb();
    if (await db.select({ id: t.courses.id }).from(t.courses).where(eq(t.courses.slug, slug)).get()) return { ok: false, error: "A course already uses that URL slug." };
    await db.insert(t.courses).values({ title, slug, qualificationId: input.qualificationId || null, pricePaise: price * 100, status: "draft", subject: "economics" });
    revalidatePath("/admin/courses");
    return { ok: true };
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    return { ok: false, error: "Couldn't create the course. Please try again." };
  }
}
