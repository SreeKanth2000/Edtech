import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";
import { canManageTestimonials } from "@/lib/permissions";
import { deleteTestimonial, saveTestimonial, setTestimonialShown, testimonialsForAdmin } from "@/lib/data/testimonials";
import { publicReviews, reviewSummary } from "@/lib/data/reviews";

/*
 * Past students' testimonials: only admins add, edit, hide or delete them; each needs
 * the student's permission; shown ones appear on the homepage marked "Past student"
 * and count in the average rating.
 */

let db: Db;
let close: () => void;
const admin = { id: "adm", role: "admin" as const };
const teacher = { id: "tch", role: "teacher" as const };
const student = { id: "stu", role: "student" as const };
const good = { name: "Priya", courseLabel: "IB Economics HL", detail: "Grade 7, May 2025", rating: 5, body: "Clear lessons and lots of exam practice.", consent: true };

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["adm", "admin"], ["tch", "teacher"], ["stu", "student"]] as const) {
    await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
    await db.insert(t.profiles).values({ id, role, fullName: id });
  }
});
afterAll(() => close());

describe("testimonials", () => {
  it("only admins can manage them", async () => {
    expect(canManageTestimonials(admin)).toBe(true);
    expect(canManageTestimonials(teacher)).toBe(false);
    expect(canManageTestimonials(student)).toBe(false);
    expect(canManageTestimonials(null)).toBe(false);
    expect((await saveTestimonial(db, teacher, good)).ok).toBe(false);
    expect((await saveTestimonial(db, student, good)).ok).toBe(false);
    expect(await testimonialsForAdmin(db, teacher)).toEqual([]);
  });

  it("needs the student's permission and sensible fields", async () => {
    expect(await saveTestimonial(db, admin, { ...good, consent: false })).toMatchObject({ ok: false });
    expect(await saveTestimonial(db, admin, { ...good, body: "Short" })).toMatchObject({ ok: false });
    expect(await saveTestimonial(db, admin, { ...good, rating: 6 })).toMatchObject({ ok: false });
    expect(await saveTestimonial(db, admin, { ...good, rating: 4.3 })).toMatchObject({ ok: false });
    expect(await saveTestimonial(db, admin, { ...good, name: " " })).toMatchObject({ ok: false });
  });

  it("shows on the homepage marked as a past student, and counts in the average", async () => {
    const a = await saveTestimonial(db, admin, good);
    const b = await saveTestimonial(db, admin, { ...good, name: "Rahul Mehta", rating: 4, detail: "" });
    expect(a.ok && b.ok).toBe(true);
    const cards = await publicReviews(db);
    expect(cards).toHaveLength(2);
    const rahul = cards.find((c) => c.firstName === "Rahul")!;
    expect(rahul.badges).toEqual(["IB Economics HL", "Past student"]);
    const priya = cards.find((c) => c.firstName === "Priya")!;
    expect(priya.badges).toEqual(["IB Economics HL", "Past student", "Grade 7, May 2025"]);
    expect(priya.photoUrl).toBeNull();
    expect(await reviewSummary(db)).toEqual({ count: 2, average: 4.5 });

    // Hiding takes it off the website; deleting removes it.
    if (!b.ok) throw new Error();
    expect((await setTestimonialShown(db, teacher, b.id, false)).ok).toBe(false);
    await setTestimonialShown(db, admin, b.id, false);
    expect((await publicReviews(db)).map((c) => c.firstName)).toEqual(["Priya"]);
    expect(await reviewSummary(db)).toEqual({ count: 1, average: 5 });
    expect((await deleteTestimonial(db, student, b.id)).ok).toBe(false);
    await deleteTestimonial(db, admin, b.id);
    expect(await testimonialsForAdmin(db, admin)).toHaveLength(1);
  });

  it("edits keep it on the website", async () => {
    const [row] = await testimonialsForAdmin(db, admin);
    await saveTestimonial(db, admin, { ...good, body: "Updated: clear lessons and great practice papers." }, row.id);
    expect((await publicReviews(db))[0].body).toBe("Updated: clear lessons and great practice papers.");
  });
});
