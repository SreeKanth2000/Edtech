import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Free enrolment (FREE_ENROLMENT, on by default): Enrol creates a "free"
 * enrolment, places the student in a batch with a teacher, never duplicates,
 * and works for every course: drafts too, and a subject page with no course
 * yet gets a draft one. Refused only when the setting is off.
 */

let db: Db;
let close: () => void;
let current: { id: string; role: t.Role; consentPending?: boolean } | null = null;

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => current,
  requireRole: async (role: string) => {
    if (!current || current.role !== role) throw new Error("NEXT_REDIRECT");
    return current;
  },
}));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { enrolSelf, enrolInOffering } = await import("@/app/learn/enrol/actions");
const { isFreeEnrolment } = await import("@/lib/enrolment-mode");
const { eq } = await import("drizzle-orm");

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}
const enrolmentsOf = (studentId: string) => db.select().from(t.enrolments).where(eq(t.enrolments.studentId, studentId));

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["s1", "student"], ["s2", "student"], ["s3", "student"], ["tch", "teacher"]] as const) await person(id, role);
  await db.insert(t.courses).values([
    { id: "hl", slug: "ib-econ-hl", title: "IB Economics HL", subject: "Economics", status: "published", offeringId: "ib-economics", level: "hl" },
    { id: "sl", slug: "ib-econ-sl", title: "IB Economics SL", subject: "Economics", status: "published", offeringId: "ib-economics", level: "sl" },
    { id: "draft", slug: "draft", title: "Draft", subject: "Economics", status: "draft", offeringId: "ib-business-management" },
  ]);
  await db.insert(t.courseTeachers).values({ courseId: "hl", teacherId: "tch" });
});
afterAll(() => close());
afterEach(() => {
  current = null;
  delete process.env.FREE_ENROLMENT;
});

describe("the setting", () => {
  it("is on unless set to false", () => {
    expect(isFreeEnrolment()).toBe(true);
    process.env.FREE_ENROLMENT = "false";
    expect(isFreeEnrolment()).toBe(false);
    process.env.FREE_ENROLMENT = "true";
    expect(isFreeEnrolment()).toBe(true);
  });
});

describe("Enrol from the dashboard", () => {
  it("creates a free enrolment in a batch with the course's teacher", async () => {
    current = { id: "s1", role: "student" };
    expect(await enrolSelf("hl")).toEqual({ ok: true, slug: "ib-econ-hl" });
    const [e] = await enrolmentsOf("s1");
    expect([e.courseId, e.source]).toEqual(["hl", "free"]);
    const batch = await db.select().from(t.batches).where(eq(t.batches.id, e.batchId!)).get();
    expect(batch?.teacherId).toBe("tch");
  });

  it("enrolling again doesn't make a second enrolment", async () => {
    current = { id: "s1", role: "student" };
    expect((await enrolSelf("hl")).ok).toBe(true);
    expect(await enrolmentsOf("s1")).toHaveLength(1);
  });

  it("enrols in a course still being prepared, and the student can open it", async () => {
    current = { id: "s3", role: "student" };
    expect(await enrolSelf("draft")).toEqual({ ok: true, slug: "draft" });
    expect((await enrolmentsOf("s3")).map((e) => [e.courseId, e.source])).toEqual([["draft", "free"]]);
    const { canReadCourse } = await import("@/lib/permissions");
    expect(await canReadCourse(db, { id: "s3", role: "student" }, { id: "draft", status: "draft" })).toBe(true);
    expect(await canReadCourse(db, { id: "s2", role: "student" }, { id: "draft", status: "draft" })).toBe(false);
    expect((await enrolSelf("no-such-course")).ok).toBe(false);
  });

  it("refuses everything when FREE_ENROLMENT is off", async () => {
    current = { id: "s2", role: "student" };
    process.env.FREE_ENROLMENT = "false";
    expect((await enrolSelf("sl")).ok).toBe(false);
    expect((await enrolSelf("draft")).ok).toBe(false);
    expect(await enrolmentsOf("s2")).toHaveLength(0);
  });
});

describe("Enrol from a subject page", () => {
  it("sends signed-out visitors to sign up, then back to finish", async () => {
    const res = await enrolInOffering("ib-economics", "sl");
    expect(res).toMatchObject({ ok: false, goTo: expect.stringContaining("/signup?next=") });
    if (!res.ok) expect(decodeURIComponent(res.goTo!)).toContain("/learn/enrol?offering=ib-economics&level=sl");
  });

  it("enrols a student in the course for that subject and level", async () => {
    current = { id: "s2", role: "student" };
    expect(await enrolInOffering("ib-economics", "sl")).toEqual({ ok: true, slug: "ib-econ-sl" });
    expect((await enrolmentsOf("s2")).map((e) => [e.courseId, e.source])).toEqual([["sl", "free"]]);
  });

  it("enrols in a draft course when that's all the subject page has", async () => {
    current = { id: "s2", role: "student" };
    expect(await enrolInOffering("ib-business-management", "")).toEqual({ ok: true, slug: "draft" });
  });

  it("makes a draft course, named from the subject page, when there's no course yet", async () => {
    current = { id: "s2", role: "student" };
    const res = await enrolInOffering("igcse-economics-cie", "");
    expect(res.ok).toBe(true);
    const made = await db.select().from(t.courses).where(eq(t.courses.offeringId, "igcse-economics-cie")).all();
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({ status: "draft", title: "IGCSE Cambridge Economics (0455)", subject: "Economics" });
    expect((await enrolmentsOf("s2")).some((e) => e.courseId === made[0].id && e.source === "free")).toBe(true);
    // A second student joins the same course; no second draft is made.
    current = { id: "s3", role: "student" };
    expect(await enrolInOffering("igcse-economics-cie", "")).toEqual(res);
    expect(await db.select().from(t.courses).where(eq(t.courses.offeringId, "igcse-economics-cie")).all()).toHaveLength(1);
  });

  it("only students enrol", async () => {
    current = { id: "tch", role: "teacher" };
    expect((await enrolInOffering("ib-economics", "hl")).ok).toBe(false);
  });

  it("asks for parental consent first when it's pending", async () => {
    current = { id: "s2", role: "student", consentPending: true };
    expect(await enrolInOffering("ib-economics", "hl")).toMatchObject({ ok: false, goTo: "/onboarding/consent" });
  });
});
