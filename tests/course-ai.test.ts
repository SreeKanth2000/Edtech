import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import * as t from "@/db/schema";
import type { Db } from "@/db";
import { freshDb } from "./helpers/db";

/*
 * Course resources + AI assistant: search never crosses courses, the AI only
 * ever sees the requested course's passages, unverifiable output is dropped,
 * the per-teacher limit holds, and the new permission rules.
 */

// Fake Claude: records every request and answers with whatever the test sets.
const calls: { kind: "parse" | "create"; body: Record<string, unknown> }[] = [];
let parsed: unknown = null;
let created: unknown = null;
// The result cache lives in the local database: never let an earlier run's cached reply stand in for a call here.
vi.mock("@/lib/ai-cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai-cache")>()),
  aiCacheGet: async () => null,
  aiCachePut: async () => {},
}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = {
      parse: async (body: Record<string, unknown>) => {
        calls.push({ kind: "parse", body });
        return { stop_reason: "end_turn", parsed_output: parsed, usage: { input_tokens: 100, output_tokens: 50 } };
      },
      create: async (body: Record<string, unknown>) => {
        calls.push({ kind: "create", body });
        return created;
      },
    };
  },
}));

const { searchCourse, courseFolderFilter, parseIndexKey, indexKey } = await import("@/lib/resources/search");
const { askCourse, generateCourseTool } = await import("@/lib/ai-course");
const { AiError } = await import("@/lib/ai");
const { aiAllowance, logAiUsage } = await import("@/lib/ai-usage");
const P = await import("@/lib/permissions");
const { docxPages, pptxPages, txtPages } = await import("@/lib/resources/extract");
const { cleanContent } = await import("@/app/teach/courses/[courseId]/assistant/content");
const { searchResourcePages } = await import("@/lib/resources/find");

let db: Db;
let close: () => void;

const A_TEXT = "Price elasticity of demand measures how responsive quantity demanded is to a change in price.";
const B_TEXT = "Price elasticity in course B is a secret answer key that must never leak into course A.";

async function person(id: string, role: t.Role) {
  await db.insert(t.user).values({ id, name: id, email: `${id}@example.com` });
  await db.insert(t.profiles).values({ id, role, fullName: id.toUpperCase() });
  if (role === "student") await db.insert(t.students).values({ profileId: id });
  if (role === "teacher") await db.insert(t.teachers).values({ profileId: id });
}

async function resource(id: string, courseId: string, pages: string[], opts: { status?: (typeof t.RESOURCE_STATUSES)[number]; chapterId?: string | null } = {}) {
  await db.insert(t.courseResources).values({
    id,
    courseId,
    chapterId: opts.chapterId ?? null,
    title: `Book ${id}`,
    kind: "pdf",
    fileName: `${id}.pdf`,
    contentType: "application/pdf",
    sizeBytes: 10,
    storageKey: `resources/${courseId}/${id}/${id}.pdf`,
    status: opts.status ?? "ready",
  });
  for (const [i, text] of pages.entries()) await db.insert(t.courseResourcePages).values({ resourceId: id, courseId, page: i + 1, text });
}

beforeAll(async () => {
  ({ db, close } = await freshDb());
  await person("admin", "admin");
  await person("ta", "teacher");
  await person("tb", "teacher");
  await person("sa", "student");
  await person("sb", "student");
  for (const id of ["a", "b"]) await db.insert(t.courses).values({ id, slug: id, title: id.toUpperCase(), subject: "Economics", status: "published" });
  await db.insert(t.chapters).values({ id: "ch-a", courseId: "a", title: "Demand", position: 0 });
  await db.insert(t.courseTeachers).values([
    { courseId: "a", teacherId: "ta" },
    { courseId: "b", teacherId: "tb" },
  ]);
  await db.insert(t.enrolments).values({ studentId: "sa", courseId: "a", source: "admin" });
  await resource("ra", "a", [A_TEXT, "Supply shifts right when costs fall."], { chapterId: "ch-a" });
  await resource("rb", "b", [B_TEXT]);
  await resource("ra-draft", "a", ["Price elasticity draft text still being read."], { status: "processing" });
});
afterAll(() => close());
beforeEach(() => {
  calls.length = 0;
  vi.stubEnv("AI_API_KEY", "test-key");
});

describe("searching a course's resources", () => {
  it("keyword search returns only that course's ready pages", async () => {
    const hits = await searchCourse(db, "a", "price elasticity", { instance: null });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.resourceId === "ra")).toBe(true);
    expect(hits.map((h) => h.text)).not.toContain(B_TEXT);
  });

  it("AI Search gets the course folder filter, and another course's hits are dropped anyway", async () => {
    let request: { ai_search_options?: { retrieval?: { filters?: unknown } } } | null = null;
    const instance = {
      search: async (req: typeof request) => {
        request = req;
        // A misbehaving index returning course B's page alongside A's.
        return { chunks: [{ item: { key: indexKey("b", "rb", 1) } }, { item: { key: indexKey("a", "ra", 2) } }] };
      },
    };
    const hits = await searchCourse(db, "a", "zzz-no-keyword-match", { instance: instance as never });
    expect(request!.ai_search_options!.retrieval!.filters).toEqual(courseFolderFilter("a"));
    expect(hits.map((h) => `${h.resourceId}#${h.page}`)).toEqual(["ra#2"]);
  });

  it("the folder filter can't match a course whose id starts with the same letters", () => {
    const f = courseFolderFilter("a").folder;
    const inRange = (k: string) => k >= f.$gte && k < f.$lt;
    expect(inRange(indexKey("a", "ra", 1))).toBe(true);
    expect(inRange(indexKey("ab", "rx", 1))).toBe(false);
    expect(inRange(indexKey("b", "rb", 1))).toBe(false);
  });

  it("parses index keys and rejects anything else", () => {
    expect(parseIndexKey(indexKey("a", "ra", 12))).toEqual({ courseId: "a", resourceId: "ra", page: 12 });
    expect(parseIndexKey("resources/a/ra/file.pdf")).toBeNull();
    expect(parseIndexKey("ai-index/a/ra/../../b/p0001.txt")).toBeNull();
  });

  it("a chapter filter keeps to that chapter's (and whole-course) resources", async () => {
    const hits = await searchCourse(db, "a", "supply", { chapterId: "ch-a", instance: null });
    expect(hits.map((h) => h.resourceId)).toEqual(["ra"]);
  });
});

describe("the AI only sees the requested course", () => {
  it("a quiz prompt contains course A's passages and none of course B's", async () => {
    const passages = await searchCourse(db, "a", "price elasticity", { instance: null });
    parsed = {
      covered: true,
      missing: "",
      questions: [
        { prompt: "What does PED measure?", options: ["Responsiveness", "Cost", "Profit", "Tax"], correct: 0, explanation: "See text.", difficulty: "easy", sources: [{ passage: 1, quote: "measures how responsive quantity demanded is" }] },
        { prompt: "Invented", options: ["a", "b", "c", "d"], correct: 1, explanation: "", difficulty: "hard", sources: [{ passage: 1, quote: "this sentence is not in any passage" }] },
      ],
    };
    const r = await generateCourseTool("quiz", { passages, ctx: { courseTitle: "A", programme: null }, opts: { topic: "PED", difficulty: "mixed", count: 2, level: "" } });
    const prompt = JSON.stringify(calls[0].body.messages);
    expect(prompt).toContain("Price elasticity of demand measures");
    expect(prompt).not.toContain("secret answer key");
    // The unverifiable question is dropped; the kept one carries its source.
    expect(r.content.tool === "quiz" && r.content.questions.map((q) => q.prompt)).toEqual(["What does PED measure?"]);
    expect(r.sources).toEqual([{ resourceId: "ra", title: "Book ra", page: 1, pageLabel: "page 1", quote: "measures how responsive quantity demanded is", scope: "library", chapter: "Demand" }]);
  });

  it("says the resources don't cover it instead of guessing", async () => {
    parsed = { covered: false, missing: "Nothing on monetary policy.", questions: [] };
    const passages = await searchCourse(db, "a", "price elasticity", { instance: null });
    await expect(
      generateCourseTool("quiz", { passages, ctx: { courseTitle: "A", programme: null }, opts: { topic: "Monetary policy", difficulty: "mixed", count: 3, level: "" } }),
    ).rejects.toThrow(AiError);
    await expect(generateCourseTool("notes", { passages: [], ctx: { courseTitle: "A", programme: null }, opts: { topic: "x", difficulty: "mixed", count: 3, level: "" } })).rejects.toThrow(
      /don't cover/,
    );
    expect(calls.filter((c) => c.kind === "parse")).toHaveLength(1); // no passages → no AI call at all
  });

  it("Ask sends search results with citations and maps each citation to its document and page", async () => {
    const passages = await searchCourse(db, "a", "price elasticity", { instance: null });
    created = {
      stop_reason: "end_turn",
      usage: { input_tokens: 300, output_tokens: 40 },
      content: [
        { type: "text", text: "It measures responsiveness to price.", citations: [{ type: "search_result_location", search_result_index: 0, cited_text: A_TEXT, source: "x", title: "y", start_block_index: 0, end_block_index: 1 }] },
      ],
    };
    const usage: unknown[] = [];
    const r = await askCourse({ question: "What is PED?", passages, ctx: { courseTitle: "A", programme: null }, level: "" }, (u) => usage.push(u));
    const sent = (calls[0].body.messages as { content: { type: string; citations?: { enabled: boolean }; content?: { text: string }[] }[] }[])[0].content;
    const results = sent.filter((b) => b.type === "search_result");
    expect(results.length).toBe(passages.length);
    expect(results.every((b) => b.citations?.enabled)).toBe(true);
    expect(JSON.stringify(results)).not.toContain("secret answer key");
    expect(r.content).toMatchObject({ tool: "ask", covered: true, answer: [{ text: "It measures responsiveness to price.", sources: [0] }] });
    expect(r.sources[0]).toMatchObject({ resourceId: "ra", page: 1 });
    expect(usage).toEqual([{ inputTokens: 300, outputTokens: 40, cacheReadTokens: 0, cacheWriteTokens: 0, model: "claude-haiku-5-5" }]);
  });

  it("an Ask answer with no citations isn't shown", async () => {
    const passages = await searchCourse(db, "a", "price elasticity", { instance: null });
    created = { stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: "From my own knowledge…", citations: null }] };
    const r = await askCourse({ question: "Who won the 1990 World Cup?", passages, ctx: { courseTitle: "A", programme: null }, level: "" });
    expect(r.content).toMatchObject({ covered: false, answer: [] });
    expect(JSON.stringify(r.content)).not.toContain("own knowledge");
  });

  it("a reply that cites one passage but says the resources don't cover the question isn't shown", async () => {
    const passages = await searchCourse(db, "a", "price elasticity", { instance: null });
    const cite = { type: "search_result_location", search_result_index: 0, cited_text: A_TEXT, source: "x", title: "y", start_block_index: 0, end_block_index: 1 };
    created = {
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
      content: [
        { type: "text", text: "PED measures how demand responds to price.", citations: [cite] },
        { type: "text", text: " The course resources don't cover what demand means on its own.", citations: null },
      ],
    };
    const r = await askCourse({ question: "What is demand?", passages, ctx: { courseTitle: "A", programme: null }, level: "", audience: "student" });
    expect(r.content).toMatchObject({ covered: false, answer: [] });
    expect(String((calls.at(-1)!.body.system as { text: string }[])[0].text)).toContain("[NOT COVERED]");
  });
});

describe("per-teacher AI limit", () => {
  it("counts the last 24 hours only", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_PER_TEACHER", "3");
    for (let i = 0; i < 2; i++) await logAiUsage(db, { teacherId: "ta", courseId: "a", tool: "quiz", model: "m", inputTokens: 1, outputTokens: 1, ok: true });
    await db.insert(t.aiUsage).values({ teacherId: "ta", courseId: "a", tool: "quiz", ok: true, createdAt: new Date(Date.now() - 25 * 3600 * 1000) });
    expect(await aiAllowance(db, "ta")).toEqual({ used: 2, limit: 3, left: 1 });
    // A failure that never reached the model (no tokens) doesn't use up the allowance…
    await logAiUsage(db, { teacherId: "ta", courseId: "a", tool: "ask", model: "m", inputTokens: 0, outputTokens: 0, ok: false });
    expect((await aiAllowance(db, "ta")).left).toBe(1);
    // …one that used tokens does.
    await logAiUsage(db, { teacherId: "ta", courseId: "a", tool: "ask", model: "m", inputTokens: 1, outputTokens: 1, ok: false });
    expect((await aiAllowance(db, "ta")).left).toBe(0);
    expect((await aiAllowance(db, "tb")).left).toBe(3);
  });
});

describe("permissions for resources and AI drafts", () => {
  const actor = (id: string, role: t.Role) => ({ id, role });
  it("resources: the course's teachers and admins only", async () => {
    expect(await P.canManageCourseResources(db, actor("ta", "teacher"), "a")).toBe(true);
    expect(await P.canManageCourseResources(db, actor("tb", "teacher"), "a")).toBe(false);
    expect(await P.canManageCourseResources(db, actor("admin", "admin"), "a")).toBe(true);
    expect(await P.canManageCourseResources(db, actor("sa", "student"), "a")).toBe(false);
  });
  it("the assistant: the course's teachers", async () => {
    expect(await P.canUseAiAssistant(db, actor("ta", "teacher"), "a")).toBe(true);
    expect(await P.canUseAiAssistant(db, actor("tb", "teacher"), "a")).toBe(false);
    expect(await P.canUseAiAssistant(db, actor("sa", "student"), "a")).toBe(false);
  });
  it("drafts: staff edit; students read only published notes and flashcards of their own course", async () => {
    const notes = { courseId: "a", tool: "notes", status: "published" };
    expect(await P.canEditAiDraft(db, actor("ta", "teacher"), notes)).toBe(true);
    expect(await P.canEditAiDraft(db, actor("tb", "teacher"), notes)).toBe(false);
    expect(await P.canEditAiDraft(db, actor("sa", "student"), notes)).toBe(false);
    expect(await P.canReadPublishedAiDraft(db, actor("sa", "student"), notes)).toBe(true);
    expect(await P.canReadPublishedAiDraft(db, actor("sa", "student"), { ...notes, status: "draft" })).toBe(false);
    expect(await P.canReadPublishedAiDraft(db, actor("sa", "student"), { ...notes, tool: "quiz" })).toBe(false);
    expect(await P.canReadPublishedAiDraft(db, actor("sb", "student"), notes)).toBe(false);
  });
  it("files: Library originals readable by admins only (teachers' AI uses them); the AI index is never served", async () => {
    const key = "resources/a/ra/ra.pdf";
    expect(await P.canReadFile(db, actor("admin", "admin"), key)).toBe(true);
    expect(await P.canReadFile(db, actor("ta", "teacher"), key)).toBe(false); // teaches the course, still can't open the book
    expect(await P.canReadFile(db, actor("tb", "teacher"), key)).toBe(false);
    expect(await P.canReadFile(db, actor("sa", "student"), key)).toBe(false);
    expect(await P.canReadFile(db, actor("admin", "admin"), indexKey("a", "ra", 1))).toBe(false);
    expect(await P.canWriteFile(db, actor("ta", "teacher"), indexKey("a", "ra", 1))).toBe(false);
  });
  it("AI usage: admin only", () => {
    expect(P.canViewAiUsage(actor("admin", "admin"))).toBe(true);
    expect(P.canViewAiUsage(actor("ta", "teacher"))).toBe(false);
  });
});

describe("reading Word, PowerPoint and text files", () => {
  it("splits a .docx into sections", () => {
    const xml = (s: string) =>
      `<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`;
    const doc = `<?xml version="1.0"?><w:document><w:body>${xml("Demand &amp; supply")}${xml("Price elasticity explained.")}</w:body></w:document>`;
    const pages = docxPages(zipSync({ "word/document.xml": strToU8(doc) }));
    expect(pages.join("\n")).toContain("Demand & supply");
    expect(pages.join("\n")).toContain("Price elasticity explained.");
  });
  it("reads .pptx slides in order, with speaker notes", () => {
    const slide = (s: string) => `<p:sld><a:p><a:r><a:t>${s}</a:t></a:r></a:p></p:sld>`;
    const bytes = zipSync({
      "ppt/slides/slide2.xml": strToU8(slide("Second slide")),
      "ppt/slides/slide10.xml": strToU8(slide("Tenth slide")),
      "ppt/slides/slide1.xml": strToU8(slide("First slide")),
      "ppt/notesSlides/notesSlide1.xml": strToU8(`<p:notes><a:p><a:r><a:t>Say hello</a:t></a:r></a:p><a:p><a:r><a:t>1</a:t></a:r></a:p></p:notes>`),
    });
    const pages = pptxPages(bytes);
    expect(pages[0]).toContain("First slide");
    expect(pages[0]).toContain("Say hello");
    expect(pages[1]).toContain("Second slide");
    expect(pages[2]).toContain("Tenth slide");
  });
  it("reads plain text", () => {
    expect(txtPages(strToU8("Hello\n\nWorld")).join(" ")).toContain("World");
  });
});

describe("saving an edited draft", () => {
  it("can't change the tool or point at sources that don't exist", () => {
    expect(cleanContent("quiz", { tool: "notes", sections: [] }, 2)).toBeNull();
    const c = cleanContent(
      "flashcards",
      { tool: "flashcards", cards: [{ front: "F", back: "B", sources: [0, 1, 5, -1, "x"] }] },
      2,
    );
    expect(c).toEqual({ tool: "flashcards", cards: [{ front: "F", back: "B", sources: [0, 1] }] });
  });
});

describe("teacher keyword search (no AI)", () => {
  it("finds this course's ready pages, with highlighted snippets", async () => {
    const hits = await searchResourcePages(db, "a", "price elasticity", null);
    expect(hits.map((h) => `${h.resourceId}#${h.page}`)).toEqual(["ra#1"]);
    expect(hits[0].snippet).toContain("\u0001");
    expect(hits[0]).toMatchObject({ title: "Book ra", pageLabel: "page 1", courseTitle: "A" });
  });
  it("never returns another course's pages; admins can search them all", async () => {
    expect((await searchResourcePages(db, "a", "secret answer key", null)).length).toBe(0);
    expect((await searchResourcePages(db, null, "secret answer key", null)).map((h) => h.courseId)).toEqual(["b"]);
  });
  it("matches word beginnings, needs every word first, then falls back to any", async () => {
    expect((await searchResourcePages(db, "a", "elastic", null)).length).toBe(1);
    expect((await searchResourcePages(db, "a", "supply costs", null)).map((h) => h.page)).toEqual([2]);
    expect((await searchResourcePages(db, "a", "supply zebra", null)).map((h) => h.page)).toEqual([2]);
    expect(await searchResourcePages(db, "a", "  ", null)).toEqual([]);
  });
  it("skips files that aren't ready", async () => {
    expect((await searchResourcePages(db, "a", "draft text", null)).length).toBe(0);
  });
  it("search syntax in the query can't break out", async () => {
    await expect(searchResourcePages(db, "a", 'price" OR course_id:b NEAR(', null)).resolves.toBeInstanceOf(Array);
  });
});
