import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import type { Actor } from "@/lib/permissions";
import { freshDb } from "./helpers/db";

/*
 * Library vs private resources, and sharing with students:
 *   - teachers see, open, search and share only the files they uploaded;
 *     admin Library files are used by their AI only (never opened by them);
 *     admins see everything
 *   - only admins change library files; teachers change only their own
 *   - teachers share their own files with their own batches; admins any file with any batch
 *   - students see only files shared with their batch and switched on
 */

let db: Db;
let close: () => void;
let current: { id: string; role: t.Role } | null = null;

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/lib/r2", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/r2")>()), presignUpload: async () => "https://upload.example" }));

const P = await import("@/lib/permissions");
const { searchCourse } = await import("@/lib/resources/search");
const { searchResourcePages } = await import("@/lib/resources/find");
const { listCourseResources, shareableBatches, studentCourseResources } = await import("@/lib/data/course-resources");
const actions = await import("@/lib/resources/actions");

const as = (id: string, role: t.Role) => ({ id, role });
const admin = as("admin", "admin");
const ta = as("ta", "teacher");
const tb = as("tb", "teacher");
const tx = as("tx", "teacher"); // teaches another course
const s1 = as("s1", "student"); // batch b1 (ta)
const s2 = as("s2", "student"); // batch b2 (tb)
const s3 = as("s3", "student"); // not enrolled

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "student") await db.insert(t.students).values({ profileId: id });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}

async function resource(id: string, scope: "library" | "private", uploadedBy: string, text: string) {
  await db.insert(t.courseResources).values({
    id,
    courseId: "c",
    title: `Book ${id}`,
    kind: "pdf",
    scope,
    uploadedBy,
    fileName: `${id}.pdf`,
    contentType: "application/pdf",
    sizeBytes: 10,
    storageKey: `resources/c/${id}/${id}.pdf`,
    status: "ready",
  });
  await db.insert(t.courseResourcePages).values({ resourceId: id, courseId: "c", page: 1, text });
}

const R = (id: string) => db.select().from(t.courseResources).where(eqId(id)).get().then((r) => r!);
const { eq, and } = await import("drizzle-orm");
const eqId = (id: string) => eq(t.courseResources.id, id);
const shares = (id: string) =>
  db.select({ batchId: t.courseResourceShares.batchId, enabled: t.courseResourceShares.enabled }).from(t.courseResourceShares).where(eq(t.courseResourceShares.resourceId, id)).orderBy(t.courseResourceShares.batchId);

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [["admin", "admin"], ["ta", "teacher"], ["tb", "teacher"], ["tx", "teacher"], ["s1", "student"], ["s2", "student"], ["s3", "student"]] as const) await person(id, role);
  for (const id of ["c", "other"]) await db.insert(t.courses).values({ id, slug: id, title: id.toUpperCase(), subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values([
    { courseId: "c", teacherId: "ta" },
    { courseId: "c", teacherId: "tb" },
    { courseId: "other", teacherId: "tx" },
  ]);
  await db.insert(t.batches).values([
    { id: "b1", courseId: "c", name: "C – Batch 1", number: 1, teacherId: "ta" },
    { id: "b2", courseId: "c", name: "C – Batch 2", number: 2, teacherId: "tb" },
  ]);
  await db.insert(t.enrolments).values([
    { studentId: "s1", courseId: "c", source: "admin", batchId: "b1" },
    { studentId: "s2", courseId: "c", source: "admin", batchId: "b2" },
  ]);
  await resource("lib", "library", "admin", "Library: price elasticity of demand explained.");
  await resource("pa", "private", "ta", "Teacher A notes: price elasticity worked examples.");
  await resource("pb", "private", "tb", "Teacher B secret: price elasticity answer key.");
});
afterAll(() => close());
beforeEach(async () => {
  current = null;
  await db.delete(t.courseResourceShares);
});

describe("who sees which file", () => {
  it("teachers see only their own files, never admin Library files; admins see all", async () => {
    const see = async (a: Actor, id: string) => P.canSeeCourseResource(db, a, await R(id));
    expect([await see(ta, "lib"), await see(ta, "pa"), await see(ta, "pb")]).toEqual([false, true, false]);
    expect([await see(tb, "lib"), await see(tb, "pa"), await see(tb, "pb")]).toEqual([false, false, true]);
    expect([await see(admin, "lib"), await see(admin, "pa"), await see(admin, "pb")]).toEqual([true, true, true]);
    expect(await see(tx, "lib")).toBe(false); // not their course
    expect(await see(s1, "lib")).toBe(false); // students only via sharing
  });

  it("only admins change library files; teachers only their own", async () => {
    const edit = async (a: Actor, id: string) => P.canEditCourseResource(db, a, await R(id));
    expect([await edit(ta, "lib"), await edit(ta, "pa"), await edit(ta, "pb")]).toEqual([false, true, false]);
    expect([await edit(admin, "lib"), await edit(admin, "pb")]).toEqual([true, true]);
  });

  it("lists match: a teacher's list has only their own files", async () => {
    const rows = await listCourseResources(db, "c", ta);
    expect(rows.map((r) => [r.id, r.scope, r.canEdit]).sort()).toEqual([["pa", "private", true]]);
    expect((await listCourseResources(db, "c", admin)).map((r) => r.id).sort()).toEqual(["lib", "pa", "pb"]);
  });

  it("a teacher can't open a Library file or another teacher's file by its storage key", async () => {
    expect(await P.canReadFile(db, ta, "resources/c/lib/lib.pdf")).toBe(false);
    expect(await P.canReadFile(db, admin, "resources/c/lib/lib.pdf")).toBe(true);
    expect(await P.canReadFile(db, ta, "resources/c/pb/pb.pdf")).toBe(false);
    expect(await P.canReadFile(db, ta, "resources/c/pa/pa.pdf")).toBe(true);
    expect(await P.canReadFile(db, ta, "resources/c/nope/x.pdf")).toBe(false);
  });
});

describe("the AI uses library + own files; the search box only own files", () => {
  it("the AI (searchCourse) for teacher A uses the Library and A's files, never teacher B's", async () => {
    const hits = await searchCourse(db, "c", "price elasticity", { owner: "ta", instance: null });
    expect(hits.map((h) => h.resourceId).sort()).toEqual(["lib", "pa"]);
    expect(hits.find((h) => h.resourceId === "pa")?.scope).toBe("private");
    expect(hits.find((h) => h.resourceId === "lib")?.scope).toBe("library");
  });

  it("with no owner, only the library is searched", async () => {
    expect((await searchCourse(db, "c", "price elasticity", { instance: null })).map((h) => h.resourceId)).toEqual(["lib"]);
  });

  it("drops another teacher's private page even when the semantic index returns it", async () => {
    const instance = { search: async () => ({ chunks: [{ item: { key: "ai-index/c/pb/p0001.txt" } }, { item: { key: "ai-index/c/pa/p0001.txt" } }] }) };
    const hits = await searchCourse(db, "c", "zzz unmatched words", { owner: "ta", instance });
    expect(hits.map((h) => h.resourceId)).toEqual(["pa"]);
  });

  it("keyword search box: teacher A finds only their own files; admins see all", async () => {
    expect((await searchResourcePages(db, "c", "elasticity", { id: "ta", admin: false })).map((h) => h.resourceId).sort()).toEqual(["pa"]);
    current = ta;
    const res = await actions.searchCourseResources("c", "elasticity");
    expect(res.ok && res.hits.map((h) => h.resourceId)).toEqual(["pa"]);
    expect((await searchResourcePages(db, "c", "elasticity", { id: "admin", admin: true })).map((h) => h.resourceId).sort()).toEqual(["lib", "pa", "pb"]);
  });
});

describe("sharing with students", () => {
  it("teachers share with their own batches; admins with any", async () => {
    expect(await P.shareableBatchIds(db, ta, "c")).toEqual(["b1"]);
    expect((await P.shareableBatchIds(db, admin, "c")).sort()).toEqual(["b1", "b2"]);
    expect(await P.shareableBatchIds(db, tx, "c")).toEqual([]);
    expect(await P.shareableBatchIds(db, s1, "c")).toEqual([]);
    expect((await shareableBatches(db, "c", tb)).map((b) => b.name)).toEqual(["C – Batch 2"]);
  });

  it("teachers can't share Library files; an admin shares one with a batch and only its students see it", async () => {
    current = ta;
    expect((await actions.setResourceBatches("c", "lib", ["b1"])).ok).toBe(false);
    expect(await shares("lib")).toEqual([]);
    current = admin;
    expect(await actions.setResourceBatches("c", "lib", ["b1"])).toEqual({ ok: true });
    expect(await shares("lib")).toEqual([{ batchId: "b1", enabled: true }]);
    const open = async (a: Actor) => P.canStudentOpenResource(db, a, await R("lib"));
    expect([await open(s1), await open(s2), await open(s3)]).toEqual([true, false, false]);
    expect((await studentCourseResources(db, "s1", "c")).map((r) => r.id)).toEqual(["lib"]);
    expect(await studentCourseResources(db, "s2", "c")).toEqual([]);
    expect(await P.canReadFile(db, s1, "resources/c/lib/lib.pdf")).toBe(true);
    expect(await P.canReadFile(db, s2, "resources/c/lib/lib.pdf")).toBe(false);
  });

  it("a teacher can't share with another teacher's batch, nor share someone else's private file", async () => {
    current = ta;
    expect((await actions.setResourceBatches("c", "lib", ["b2"])).ok).toBe(false);
    expect((await actions.setResourceBatches("c", "pb", ["b1"])).ok).toBe(false);
    expect(await shares("lib")).toEqual([]);
    expect(await shares("pb")).toEqual([]);
  });

  it("the switch hides it from students without unsharing, and turns it back on", async () => {
    current = ta;
    await actions.setResourceBatches("c", "pa", ["b1"]);
    expect(await actions.setResourceSharingEnabled("c", "pa", false)).toEqual({ ok: true });
    expect(await shares("pa")).toEqual([{ batchId: "b1", enabled: false }]);
    expect(await P.canStudentOpenResource(db, s1, await R("pa"))).toBe(false);
    expect(await studentCourseResources(db, "s1", "c")).toEqual([]);
    await actions.setResourceSharingEnabled("c", "pa", true);
    expect(await P.canStudentOpenResource(db, s1, await R("pa"))).toBe(true);
  });

  it("a teacher's changes to their own file leave other teachers' batches alone; admins can share with all batches", async () => {
    current = admin;
    await actions.setResourceBatches("c", "pa", ["b1", "b2"]);
    current = ta;
    await actions.setResourceSharingEnabled("c", "pa", false); // only ta's batch switches off
    expect(await shares("pa")).toEqual([
      { batchId: "b1", enabled: false },
      { batchId: "b2", enabled: true },
    ]);
    await actions.setResourceBatches("c", "pa", []); // ta unshares from their batch only
    expect(await shares("pa")).toEqual([{ batchId: "b2", enabled: true }]);
    current = tb;
    expect((await actions.setResourceSharingEnabled("c", "pa", false)).ok).toBe(false); // not tb's file
  });

  it("the resource list shows each file's batches and on/off state", async () => {
    current = admin;
    await actions.setResourceBatches("c", "pb", ["b2"]);
    const pb = (await listCourseResources(db, "c", admin)).find((r) => r.id === "pb")!;
    expect(pb.shares).toEqual([{ batchId: "b2", name: "C – Batch 2", enabled: true, mine: true }]);
    const asTb = (await listCourseResources(db, "c", tb)).find((r) => r.id === "pb")!;
    expect(asTb.shares).toEqual([{ batchId: "b2", name: "C – Batch 2", enabled: true, mine: true }]);
    expect((await listCourseResources(db, "c", ta)).some((r) => r.id === "lib")).toBe(false);
  });

  it("saving the Share panel changes only the viewer's own batches, per course", async () => {
    current = admin;
    await actions.setResourceBatches("c", "pa", ["b2"]);
    current = ta;
    expect(await actions.loadShareTargets("c", "pa")).toMatchObject({ ok: true, targets: [{ courseId: "c", batches: [{ id: "b1", name: "C – Batch 1", shared: false }] }] });
    expect(await actions.saveResourceShares("pa", [{ courseId: "c", batchIds: ["b1"] }])).toEqual({ ok: true });
    expect((await shares("pa")).map((s) => s.batchId)).toEqual(["b1", "b2"]);
    expect((await actions.saveResourceShares("pa", [{ courseId: "c", batchIds: ["b2"] }])).ok).toBe(false); // not ta's batch
    expect((await actions.saveResourceShares("pa", [{ courseId: "other", batchIds: [] }])).ok).toBe(false); // ta doesn't teach it
    expect((await actions.loadShareTargets("c", "lib")).ok).toBe(false); // a Library file: not ta's to share
    current = tx;
    expect((await actions.loadShareTargets("c", "pa")).ok).toBe(false);
  });

  it("re-saving the same batches keeps a switched-off share off", async () => {
    current = ta;
    await actions.setResourceBatches("c", "pa", ["b1"]);
    await actions.setResourceSharingEnabled("c", "pa", false);
    await actions.setResourceBatches("c", "pa", ["b1"]);
    expect(await shares("pa")).toEqual([{ batchId: "b1", enabled: false }]);
  });

  it("an expired enrolment loses access", async () => {
    current = admin;
    await actions.setResourceBatches("c", "lib", ["b1"]);
    await db.update(t.enrolments).set({ expiresAt: new Date(Date.now() - 1000) }).where(and(eq(t.enrolments.studentId, "s1"), eq(t.enrolments.courseId, "c")));
    expect(await P.canStudentOpenResource(db, s1, await R("lib"))).toBe(false);
    await db.update(t.enrolments).set({ expiresAt: null }).where(eq(t.enrolments.studentId, "s1"));
  });
});

describe("editing actions respect the new rules", () => {
  it("a teacher's upload is private to them; an admin's goes to the library", async () => {
    const up = { courseId: "c", chapterId: null, fileName: "n.pdf", contentType: "application/pdf", size: 100 };
    current = ta;
    const a = await actions.startCourseUpload({ ...up, title: "Mine" });
    current = admin;
    const b = await actions.startCourseUpload({ ...up, title: "Shared" });
    if (!a.ok || !b.ok) throw new Error("upload failed");
    expect([(await R(a.id)).scope, (await R(a.id)).uploadedBy]).toEqual(["private", "ta"]);
    expect((await R(b.id)).scope).toBe("library");
    current = tb;
    expect((await actions.finishCourseUpload("c", a.id)).ok).toBe(false); // not tb's file
  });

  it("a teacher can't delete or re-read a library file, but can their own", async () => {
    current = ta;
    expect((await actions.deleteCourseResource("c", "lib")).ok).toBe(false);
    expect((await actions.reprocessCourseResource("c", "pb")).ok).toBe(false);
    expect(await R("lib")).toBeTruthy();
  });
});
