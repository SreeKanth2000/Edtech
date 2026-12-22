import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Every teacher feature lives in exactly one place: each AI tool's drafts
 * belong to one course section, and quizzes, tests and assessments share
 * the Quizzes builder.
 */

let db: Db;
let close: () => void;
const current = { id: "tch", role: "teacher" as t.Role };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current, requireRole: async () => current }));
vi.mock("@/db", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/db")>()), getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { sectionPath, TOOL_ORDER } = await import("@/app/teach/courses/[courseId]/assistant/tools");
const { createAssessment } = await import("@/app/teach/courses/[courseId]/quizzes/actions");
const { kindLabel, ASSESSMENT_KINDS } = await import("@/lib/assessment-kinds");
const { eq } = await import("drizzle-orm");

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await db.insert(t.user).values({ id: "tch", name: "tch", email: "tch@example.com" });
  await db.insert(t.profiles).values({ id: "tch", role: "teacher", fullName: "T" });
  await db.insert(t.teachers).values({ profileId: "tch" });
  await db.insert(t.courses).values({ id: "c", slug: "c", title: "C", subject: "Economics", status: "published" });
  await db.insert(t.courseTeachers).values({ courseId: "c", teacherId: "tch" });
  await db.insert(t.chapters).values({ id: "ch", courseId: "c", title: "Unit 1", position: 0 });
});
afterAll(() => close());

describe("one place per feature", () => {
  it("maps each AI tool to its course section; Ask stays on the course page", () => {
    expect(Object.fromEntries(TOOL_ORDER.map((k) => [k, sectionPath("c", k)]))).toEqual({
      ask: "/teach/courses/c",
      quiz: "/teach/courses/c/quizzes",
      test: "/teach/courses/c/quizzes",
      slides: "/teach/courses/c/slides",
      flashcards: "/teach/courses/c/flashcards",
      notes: "/teach/courses/c/notes",
      lesson_plan: "/teach/courses/c/lesson-plans",
    });
  });
});

describe("Quizzes: quiz, test and assessment share one builder", () => {
  it("creates each type as a draft in the same table", async () => {
    for (const kind of ASSESSMENT_KINDS) {
      const res = await createAssessment({ courseId: "c", chapterId: "ch", lessonIds: [], batchId: null, kind, title: "" });
      expect(res.ok).toBe(true);
      if (!res.ok) continue;
      const row = await db.select().from(t.assessments).where(eq(t.assessments.id, res.id)).get();
      expect([row?.kind, row?.status, row?.title]).toEqual([kind, "draft", kind === "test" ? "Section test" : kind === "assessment" ? "Assessment" : "Practice quiz"]);
    }
  });

  it("refuses unknown types and labels stored ones", async () => {
    const res = await createAssessment({ courseId: "c", chapterId: "ch", lessonIds: [], batchId: null, kind: "exam" as never, title: "" });
    expect(res.ok).toBe(false);
    expect([kindLabel("quiz"), kindLabel("test"), kindLabel("assessment"), kindLabel("odd")]).toEqual(["Quiz", "Test", "Assessment", "Quiz"]);
  });
});
