import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import type { Actor } from "@/lib/permissions";
import { freshDb } from "./helpers/db";

/*
 * Library files tagged by subject (programme, board, level):
 *   - a tagged file reaches every course of that subject whose programme,
 *     board and level match; an empty tag matches anything
 *   - untagged files stay in their own course; private files never travel
 *   - teachers never open Library books: their AI uses them, for courses
 *     they teach, and loses them when they're unassigned
 *   - only admins share Library books with students, and edit tags
 */

let db: Db;
let close: () => void;
let current: { id: string; role: t.Role } | null = null;
const ai = { ask: vi.fn(), generate: vi.fn() };
const enqueued: unknown[] = [];

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => current,
  requireRole: async (role: string) => {
    if (!current || (current.role !== role && current.role !== "admin")) throw new Error("NEXT_REDIRECT");
    return current;
  },
}));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {}, redirect: () => { throw new Error("NEXT_REDIRECT"); } }));
vi.mock("@/lib/r2", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/r2")>()), isR2Configured: () => true }));
vi.mock("@/lib/jobs/queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/jobs/queue")>()),
  enqueue: async (job: unknown) => void enqueued.push(job),
}));
vi.mock("@/lib/ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/ai")>()), isAiConfigured: () => true }));
vi.mock("@/lib/ai-course", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai-course")>()),
  askCourse: (...a: unknown[]) => ai.ask(...a),
  generateCourseTool: (...a: unknown[]) => ai.generate(...a),
}));

const P = await import("@/lib/permissions");
const { searchCourse } = await import("@/lib/resources/search");
const { listCourseResources, studentCourseResources } = await import("@/lib/data/course-resources");
const { updateLibraryTags, loadShareTargets } = await import("@/lib/resources/actions");
const { shareTargets } = await import("@/lib/data/course-resources");
const { runAssistant } = await import("@/app/teach/courses/[courseId]/assistant/actions");
const { resourceMetadata, tagsFromFileName } = await import("@/lib/resources/metadata");
const { eq, and } = await import("drizzle-orm");

const as = (id: string, role: t.Role) => ({ id, role });
const admin = as("admin", "admin");
const tSl = as("t-sl", "teacher"); // IB Economics SL
const tHl = as("t-hl", "teacher"); // IB Economics HL
const tBm = as("t-bm", "teacher"); // IB Business Management
const tIg = as("t-ig", "teacher"); // IGCSE Economics (Cambridge)
const tNew = as("t-new", "teacher"); // not assigned yet

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "student") await db.insert(t.students).values({ profileId: id });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}

type Tags = { programmeId?: string; boardId?: string; subjectId?: string; level?: string };
async function book(id: string, tags: Tags, text: string, scope: "library" | "private" = "library", courseId = "home", uploadedBy = "admin") {
  await db.insert(t.courseResources).values({
    id,
    courseId,
    title: `Book ${id}`,
    kind: "pdf",
    scope,
    uploadedBy,
    fileName: `${id}.pdf`,
    contentType: "application/pdf",
    sizeBytes: 10,
    storageKey: `resources/${courseId}/${id}/${id}.pdf`,
    status: "ready",
    programmeId: tags.programmeId ?? null,
    boardId: tags.boardId ?? null,
    subjectId: tags.subjectId ?? null,
    level: tags.level ?? null,
  });
  await db.insert(t.courseResourcePages).values({ resourceId: id, courseId, page: 1, text });
}

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
const R = (id: string) => db.select().from(t.courseResources).where(eq(t.courseResources.id, id)).get().then((r) => r!);
const sees = async (a: Actor, id: string) => P.canSeeCourseResource(db, a, await R(id));

beforeAll(async () => {
  ({ db, close } = await freshDb());
  for (const [id, role] of [
    ["admin", "admin"], ["t-sl", "teacher"], ["t-hl", "teacher"], ["t-bm", "teacher"], ["t-ig", "teacher"], ["t-new", "teacher"], ["s-sl", "student"],
  ] as const) await person(id, role);
  const course = (id: string, offeringId: string | null, level: string | null) =>
    ({ id, slug: id, title: id.toUpperCase(), subject: "Economics", status: "published" as const, offeringId, level });
  await db.insert(t.courses).values([
    course("home", "ib-economics", null), // where the admin uploaded the books
    course("econ-sl", "ib-economics", "sl"),
    course("econ-hl", "ib-economics", "hl"),
    course("bm", "ib-business-management", null),
    course("igcse", "igcse-economics-cie", null),
  ]);
  await db.insert(t.courseTeachers).values([
    { courseId: "econ-sl", teacherId: "t-sl" },
    { courseId: "econ-hl", teacherId: "t-hl" },
    { courseId: "bm", teacherId: "t-bm" },
    { courseId: "igcse", teacherId: "t-ig" },
  ]);
  await db.insert(t.batches).values([
    { id: "b-sl", courseId: "econ-sl", name: "IB Economics SL – Batch 1", number: 1, teacherId: "t-sl" },
    { id: "b-hl", courseId: "econ-hl", name: "IB Economics HL – Batch 1", number: 1, teacherId: "t-hl" },
  ]);
  await db.insert(t.enrolments).values({ studentId: "s-sl", courseId: "econ-sl", source: "admin", batchId: "b-sl" });

  await book("all", { programmeId: "ib", boardId: "ib", subjectId: "economics" }, "IB economics: price elasticity of demand for SL and HL.");
  await book("hl", { programmeId: "ib", boardId: "ib", subjectId: "economics", level: "hl" }, "HL only: price elasticity and the theory of the firm.");
  await book("igb", { programmeId: "igcse", subjectId: "economics" }, "IGCSE price elasticity revision.");
  await book("untagged", {}, "Untagged price elasticity notes.");
  // A teacher's private file, even with a subject set, stays in its own course.
  await book("priv", { subjectId: "economics" }, "SL teacher's private price elasticity answers.", "private", "econ-sl", "t-sl");
});
afterAll(() => close());
beforeEach(() => {
  current = null;
  enqueued.length = 0;
  ai.ask.mockReset();
  ai.generate.mockReset();
});

describe("tagged library files reach matching courses", () => {
  it("each course's list (admin view) holds its subject's books, narrowed by programme and level; teachers list only their own", async () => {
    expect(ids(await listCourseResources(db, "econ-sl", admin))).toEqual(["all", "priv"]);
    expect(ids(await listCourseResources(db, "econ-hl", admin))).toEqual(["all", "hl"]);
    expect(ids(await listCourseResources(db, "bm", admin))).toEqual([]);
    expect(ids(await listCourseResources(db, "igcse", admin))).toEqual(["igb"]);
    expect(ids(await listCourseResources(db, "econ-sl", tSl))).toEqual(["priv"]);
    expect(ids(await listCourseResources(db, "econ-hl", tHl))).toEqual([]);
    // A course with no level gets every level's books.
    expect(ids(await listCourseResources(db, "home", admin))).toEqual(["all", "hl", "igb", "untagged"]);
  });

  it("teachers can't open Library books, even the ones their courses' AI uses; admins can", async () => {
    expect([await sees(tSl, "all"), await sees(tSl, "hl"), await sees(tSl, "igb"), await sees(tSl, "untagged")]).toEqual([false, false, false, false]);
    expect([await sees(tHl, "all"), await sees(tHl, "hl")]).toEqual([false, false]);
    expect([await sees(tIg, "igb"), await sees(tIg, "all")]).toEqual([false, false]);
    expect(await P.canReadFile(db, tHl, "resources/home/hl/hl.pdf")).toBe(false);
    expect(await P.canReadFile(db, admin, "resources/home/hl/hl.pdf")).toBe(true);
    expect(await sees(tSl, "priv")).toBe(true); // their own upload
  });

  it("private files never travel, whatever their tags", async () => {
    expect(await sees(tHl, "priv")).toBe(false);
    expect(ids(await listCourseResources(db, "econ-hl", tHl))).not.toContain("priv");
  });

  it("assigning a teacher gives their AI the course's books; removing the assignment takes them away", async () => {
    expect(await P.canUseAiAssistant(db, tNew, "econ-hl")).toBe(false);
    await db.insert(t.courseTeachers).values({ courseId: "econ-hl", teacherId: "t-new" });
    expect(await P.canUseAiAssistant(db, tNew, "econ-hl")).toBe(true);
    expect([await sees(tNew, "all"), await sees(tNew, "hl")]).toEqual([false, false]); // still can't open them
    current = tNew;
    expect((await runAssistant("econ-hl", {
      tool: "ask", question: "What is quantitative easing?", topic: "", chapterId: null, level: "", difficulty: "mixed", count: 5, minutes: 60, paperIndex: null,
    } as Parameters<typeof runAssistant>[1])).ok).toBe(false); // runs (nothing matches), so access is granted
    await db.delete(t.courseTeachers).where(and(eq(t.courseTeachers.courseId, "econ-hl"), eq(t.courseTeachers.teacherId, "t-new")));
    expect(await P.canUseAiAssistant(db, tNew, "econ-hl")).toBe(false);
    const res = await runAssistant("econ-hl", {
      tool: "ask", question: "price elasticity", topic: "", chapterId: null, level: "", difficulty: "mixed", count: 5, minutes: 60, paperIndex: null,
    } as Parameters<typeof runAssistant>[1]);
    expect(res).toMatchObject({ ok: false });
    expect("notCovered" in res && res.notCovered).toBeFalsy(); // refused, not searched
    expect(ai.ask).not.toHaveBeenCalled();
  });
});

describe("the AI assistant searches exactly the reachable books", () => {
  it("HL course: tagged books plus the teacher's own files, never another course's private file", async () => {
    const hits = await searchCourse(db, "econ-hl", "price elasticity", { owner: "t-hl", instance: null });
    expect([...new Set(hits.map((h) => h.resourceId))].sort()).toEqual(["all", "hl"]);
  });

  it("SL course: the SL teacher's own file and the all-levels book, not the HL book", async () => {
    const hits = await searchCourse(db, "econ-sl", "price elasticity", { owner: "t-sl", instance: null });
    expect([...new Set(hits.map((h) => h.resourceId))].sort()).toEqual(["all", "priv"]);
  });

  it("drops pages from books the course doesn't reach even when the semantic index returns them", async () => {
    const instance = {
      search: async () => ({
        chunks: [
          { item: { key: "ai-index/home/hl/p0001.txt" } },
          { item: { key: "ai-index/home/igb/p0001.txt" } },
          { item: { key: "ai-index/econ-sl/priv/p0001.txt" } },
          { item: { key: "ai-index/home/all/p0001.txt" } },
        ],
      }),
    };
    const hits = await searchCourse(db, "econ-sl", "zzz unmatched words", { owner: "t-sl", instance });
    expect(hits.map((h) => h.resourceId).sort()).toEqual(["all", "priv"]);
    const other = await searchCourse(db, "econ-hl", "zzz unmatched words", { owner: "t-hl", instance });
    expect(other.map((h) => h.resourceId).sort()).toEqual(["all", "hl"]);
  });

  it("when nothing matches, it says so without calling the AI or using a request", async () => {
    current = tHl;
    const res = await runAssistant("econ-hl", {
      tool: "ask", question: "What is quantitative easing?", topic: "", chapterId: null, level: "", difficulty: "mixed", count: 5, minutes: 60, paperIndex: null,
    } as Parameters<typeof runAssistant>[1]);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.notCovered).toMatchObject({ usedRequest: false, searched: { library: 2, mine: 0 } });
    expect(ai.ask).not.toHaveBeenCalled();
    expect(ai.generate).not.toHaveBeenCalled();
  });
});

describe("sharing a tagged book with another course's students", () => {
  it("teachers can't share Library books; an admin shares the all-levels book with an SL batch, not the HL book", async () => {
    expect(await P.canShareCourseResource(db, tSl, "all", "econ-sl")).toBe(false);
    expect(await P.canShareCourseResource(db, admin, "all", "econ-sl")).toBe(true);
    expect(await P.canShareCourseResource(db, admin, "hl", "econ-sl")).toBe(false);
    await db.insert(t.courseResourceShares).values({ resourceId: "all", batchId: "b-sl", enabled: true });
    const student = { id: "s-sl", role: "student" as const };
    expect(await P.canStudentOpenResource(db, student, { id: "all", status: "ready" })).toBe(true);
    expect((await studentCourseResources(db, "s-sl", "econ-sl")).map((r) => r.id)).toEqual(["all"]);
    await db.delete(t.courseResourceShares);
  });

  it("the Share panel lists only courses the file belongs to and the viewer teaches, the current course first", async () => {
    const view = (r: Awaited<ReturnType<typeof shareTargets>>) => r.map((c) => [c.courseId, c.batches.map((b) => b.name)]);
    expect(view(await shareTargets(db, admin, "all", "econ-hl"))).toEqual([
      ["econ-hl", ["IB Economics HL – Batch 1"]],
      ["econ-sl", ["IB Economics SL – Batch 1"]],
    ]);
    expect(view(await shareTargets(db, admin, "hl", "econ-hl"))).toEqual([["econ-hl", ["IB Economics HL – Batch 1"]]]);
    expect(await shareTargets(db, tSl, "all", "econ-sl")).toEqual([]); // a Library book: not the teacher's to share
    expect(view(await shareTargets(db, tSl, "priv", "econ-sl"))).toEqual([["econ-sl", ["IB Economics SL – Batch 1"]]]);
    current = tSl;
    expect((await loadShareTargets("econ-sl", "all")).ok).toBe(false);
    expect(await loadShareTargets("econ-sl", "priv")).toMatchObject({ ok: true, targets: [{ courseId: "econ-sl" }] });
  });
});

describe("editing tags", () => {
  const tags = (x: Partial<Record<"programmeId" | "boardId" | "subjectId" | "level" | "unit", string | null>>) => ({
    programmeId: null, boardId: null, subjectId: null, level: null, unit: null, ...x,
  });

  it("only admins can tag, and only library files", async () => {
    current = tSl;
    expect((await updateLibraryTags("untagged", tags({ subjectId: "economics" }))).ok).toBe(false);
    current = admin;
    expect((await updateLibraryTags("priv", tags({ subjectId: "economics" }))).ok).toBe(false);
  });

  it("rejects unknown ids, and programme or level without a subject", async () => {
    current = admin;
    expect((await updateLibraryTags("untagged", tags({ subjectId: "astrology" }))).ok).toBe(false);
    expect((await updateLibraryTags("untagged", tags({ programmeId: "ib" }))).ok).toBe(false);
    expect((await updateLibraryTags("untagged", tags({ level: "hl" }))).ok).toBe(false);
  });

  it("tagging a file gives matching courses' AI the file and rewrites its R2 metadata; clearing undoes it", async () => {
    current = admin;
    const bmAi = async () => (await searchCourse(db, "bm", "price elasticity", { owner: "t-bm", instance: null })).map((h) => h.resourceId);
    expect(await bmAi()).not.toContain("untagged");
    expect(await updateLibraryTags("untagged", tags({ programmeId: "ib", subjectId: "business-management", level: "HL", unit: "Unit 4: Marketing" }))).toEqual({ ok: true });
    const r = await R("untagged");
    expect([r.programmeId, r.subjectId, r.level, r.unit]).toEqual(["ib", "business-management", "hl", "Unit 4: Marketing"]);
    expect(enqueued).toEqual([{ type: "resource.retag", resourceId: "untagged", fromPage: 0 }]);
    expect(await bmAi()).toContain("untagged"); // BM course has no level, so the HL book reaches it
    expect(await sees(tBm, "untagged")).toBe(false); // the teacher still can't open it
    expect(await updateLibraryTags("untagged", tags({}))).toEqual({ ok: true });
    expect(await bmAi()).not.toContain("untagged");
  });
});

describe("file names and R2 metadata", () => {
  it("reads tags from imported file names", () => {
    expect(tagsFromFileName("ib-economics-hl_paper-3-guide_oxford-2020.pdf")).toEqual({ programmeId: "ib", subjectId: "economics", level: "hl" });
    expect(tagsFromFileName("ib-business-management_course-companion.pdf")).toEqual({ programmeId: "ib", subjectId: "business-management", level: null });
    expect(tagsFromFileName("Economics textbook.pdf")).toBeNull();
  });

  it("writes ids and tags as R2 metadata, page number on page files", () => {
    const m = resourceMetadata(
      { id: "r1", courseId: "c1", scope: "library", programmeId: "ib", boardId: "ib", subjectId: "economics", level: "hl", unit: "Unit 2: Micro" },
      7,
    );
    expect(m).toEqual({
      course_id: "c1", resource_id: "r1", scope: "library", page: "7", programme: "ib", board: "ib", subject: "economics", level: "hl", unit: "Unit%202%3A%20Micro",
    });
    expect(resourceMetadata({ id: "r1", courseId: "c1", scope: "private", programmeId: null, boardId: null, subjectId: null, level: null, unit: null })).toEqual({
      course_id: "c1", resource_id: "r1", scope: "private",
    });
  });
});

describe("chapter, lesson and textbook tags", () => {
  const tags = (x: Record<string, string | null | undefined>) => ({ programmeId: "ib", boardId: "ib", subjectId: "economics", level: null, unit: null, ...x });
  beforeAll(async () => {
    await db.insert(t.chapters).values([
      { id: "ch-home-1", courseId: "home", title: "Unit 2: Microeconomics", position: 2 },
      { id: "ch-home-2", courseId: "home", title: "Unit 3: Macroeconomics", position: 3 },
      { id: "ch-sl-1", courseId: "econ-sl", title: "Unit 2: Microeconomics", position: 2 },
    ]);
    await db.insert(t.lessons).values([
      { id: "ls-1", courseId: "home", chapterId: "ch-home-1", title: "Price elasticity", kind: "notes" as const },
      { id: "ls-2", courseId: "home", chapterId: "ch-home-2", title: "Inflation", kind: "notes" as const },
    ]);
  });

  it("checks the type, chapter and lesson against the file's own course", async () => {
    current = admin;
    expect(await updateLibraryTags("all", tags({ category: "nonsense" }))).toMatchObject({ ok: false });
    expect(await updateLibraryTags("all", tags({ chapterId: "ch-sl-1" }))).toMatchObject({ ok: false, error: expect.stringContaining("isn't part of this file's course") });
    expect(await updateLibraryTags("all", tags({ chapterId: "ch-home-1", lessonId: "ls-2" }))).toMatchObject({ ok: false, error: expect.stringContaining("chosen chapter") });
    expect(await updateLibraryTags("all", tags({ category: "textbook", bookTitle: " Economics Course Companion ", chapterId: "ch-home-1", lessonId: "ls-1" }))).toEqual({ ok: true });
    expect(await R("all")).toMatchObject({ category: "textbook", bookTitle: "Economics Course Companion", chapterId: "ch-home-1", lessonId: "ls-1" });

    // Changing the chapter clears a lesson from the old chapter.
    expect(await updateLibraryTags("all", tags({ chapterId: "ch-home-2" }))).toEqual({ ok: true });
    expect(await R("all")).toMatchObject({ chapterId: "ch-home-2", lessonId: null, bookTitle: "Economics Course Companion" });

    current = tSl;
    expect((await updateLibraryTags("all", tags({ bookTitle: "Mine now" }))).ok).toBe(false);
  });

  it("narrowing the AI by textbook or lesson searches only those pages", async () => {
    current = admin;
    await updateLibraryTags("all", tags({ bookTitle: "Economics Course Companion", chapterId: "ch-home-1", lessonId: "ls-1" }));
    const hits = async (o: { bookTitle?: string; lessonId?: string }) =>
      (await searchCourse(db, "econ-sl", "price elasticity", { owner: "t-sl", instance: null, ...o })).map((h) => h.resourceId).sort();
    expect(await hits({})).toEqual(["all", "priv"]);
    expect(await hits({ bookTitle: "Economics Course Companion" })).toEqual(["all"]);
    expect(await hits({ bookTitle: "Another book" })).toEqual([]);
    // A lesson keeps its own files plus files with no lesson (most files cover a chapter or more).
    expect(await hits({ lessonId: "ls-1" })).toEqual(["all", "priv"]);
    expect(await hits({ lessonId: "ls-2" })).toEqual(["priv"]); // the book is tagged to another lesson
    // Passages carry the chapter name, so sources read "title · chapter · page".
    const [p] = await searchCourse(db, "econ-sl", "price elasticity", { owner: null, instance: null, bookTitle: "Economics Course Companion" });
    expect(p.chapter).toBe("Unit 2: Microeconomics");
  });
});
