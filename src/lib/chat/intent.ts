/*
 * Reads a teacher's chat message with plain rules (no AI): what they want made
 * (quiz, assessment, flashcards, notes, slides, lesson plan, or a question about
 * the material), how much of it, and from which part of the course (unit,
 * lesson, textbook, topic). When something essential is missing it returns one
 * short follow-up question, and the reply is read together with the first message.
 */

export type ChatTool = "ask" | "quiz" | "test" | "slides" | "flashcards" | "notes" | "lesson_plan";
export type ChatDifficulty = "easy" | "medium" | "hard" | "mixed";

export type ChatCourse = {
  chapters: { id: string; title: string }[];
  lessons: { id: string; chapterId: string; title: string }[];
  books: string[];
};

/** What has been understood so far (kept between a follow-up question and its answer). */
export type ChatIntent = {
  tool: ChatTool;
  question: string;
  topic: string;
  chapterId: string | null;
  lessonId: string | null;
  bookTitle: string | null;
  count: number | null;
  optionCount: number | null;
  totalMarks: number | null;
  minutes: number | null;
  difficulty: ChatDifficulty;
};

export type ChatScope = { chapterId: string | null; lessonId: string | null };

export type ChatParse =
  | { kind: "run"; intent: ChatIntent; scopeLabel: string }
  | { kind: "follow_up"; intent: ChatIntent; question: string; scopeLabel: string };

/** Counts and defaults per tool. */
export const CHAT_LIMITS: Record<Exclude<ChatTool, "ask" | "lesson_plan">, { min: number; max: number; fallback: number | null; noun: string }> = {
  quiz: { min: 2, max: 30, fallback: null, noun: "question" },
  test: { min: 1, max: 20, fallback: null, noun: "question" },
  flashcards: { min: 4, max: 40, fallback: 15, noun: "card" },
  slides: { min: 3, max: 20, fallback: 8, noun: "slide" },
  notes: { min: 2, max: 12, fallback: 5, noun: "section" },
};

export const TOOL_NAME: Record<ChatTool, string> = {
  ask: "Answer",
  quiz: "Quiz",
  test: "Assessment",
  slides: "Slides",
  flashcards: "Flashcards",
  notes: "Notes",
  lesson_plan: "Lesson plan",
};

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, a: 1, an: 1,
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9'.\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** "ten" → 10, "10" → 10. */
function num(token: string | undefined): number | null {
  if (!token) return null;
  if (/^\d+$/.test(token)) return Number(token);
  return WORD_NUMBERS[token] ?? null;
}

const N = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty)";

function detectTool(t: string): ChatTool | null {
  if (/\blesson[\s-]*plans?\b|\bplan (a|the|my|one) lesson\b/.test(t)) return "lesson_plan";
  if (/\bflash[\s-]*cards?\b|\brevision cards?\b/.test(t)) return "flashcards";
  if (/\bslides?\b|\bslide deck\b|\bdeck\b|\bpresentation\b|\bpowerpoint\b|\bppt\b/.test(t)) return "slides";
  if (/\bassessments?\b|\btests?\b|\bexam\b|\bpaper\b|\bwritten questions?\b|\bmark scheme\b/.test(t)) return "test";
  if (/\bquiz(zes)?\b|\bmcqs?\b|\bmultiple[\s-]choice\b/.test(t)) return "quiz";
  if (/\bnotes\b|\bstudy notes\b|\brevision notes\b|\bsummar(y|ise|ize)\b/.test(t)) return "notes";
  return null;
}

function detectDifficulty(t: string): ChatDifficulty | null {
  if (/\b(easy|simple|basic)\b/.test(t)) return "easy";
  if (/\b(hard|difficult|challenging|tough)\b/.test(t)) return "hard";
  if (/\bmedium\b/.test(t)) return "medium";
  if (/\bmixed\b/.test(t)) return "mixed";
  return null;
}

/** Numbers that come with a unit word ("10 questions", "4 options", "40 marks", "45 minutes"). */
function detectNumbers(t: string) {
  const grab = (re: RegExp) => num(re.exec(t)?.[1]);
  const count =
    grab(new RegExp(`${N}[\\s-]*(?:(?:easy|medium|hard|mixed|short|quick|simple|difficult)\\s+)?(?:mcqs?|questions?|qs|cards?|flash[\\s-]*cards?|slides?|sections?|items?|terms?)\\b`)) ??
    grab(new RegExp(`\\b(?:of|with)\\s+${N}\\s+(?:multiple[\\s-]choice\\s+)?(?:questions?|mcqs?)`));
  const optionCount = grab(new RegExp(`${N}[\\s-]*(?:options?|choices?|answers? each|alternatives?)\\b`));
  const totalMarks = grab(new RegExp(`${N}[\\s-]*marks?\\b`));
  const hours = grab(/(\d+|one|two)\s*(?:hours?|hrs?)\b/);
  const minutes = grab(new RegExp(`${N}[\\s-]*(?:minutes?|mins?)\\b`)) ?? (hours ? hours * 60 : null);
  return { count, optionCount, totalMarks, minutes };
}

/** Bare numbers in a reply to a follow-up ("10, 4" or "10 and 4 options"). */
function bareNumbers(t: string): number[] {
  return [...t.matchAll(new RegExp(`\\b${N}\\b`, "g"))].map((m) => num(m[1])).filter((n): n is number => n !== null && n > 0);
}

/** Chapter by "unit/chapter/topic N": a chapter titled "Unit N…" first, else the Nth chapter. */
function chapterByNumber(t: string, course: ChatCourse) {
  const m = /\b(?:unit|chapter|topic|module)\s*(\d+)\b/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  const titled = course.chapters.find((c) => new RegExp(`^(?:unit|chapter|topic|module)\\s*${n}\\b`).test(norm(c.title)));
  return titled ?? course.chapters[n - 1] ?? null;
}

/** "lesson N": the Nth lesson of the chosen chapter, else of the whole course. */
function lessonByNumber(t: string, course: ChatCourse, chapterId: string | null) {
  const m = /\blesson\s*(\d+)\b/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  const pool = chapterId ? course.lessons.filter((l) => l.chapterId === chapterId) : course.lessons;
  return pool[n - 1] ?? null;
}

const STOP = new Set(["the", "and", "of", "a", "an", "in", "on", "to", "for", "with", "unit", "chapter", "lesson", "topic", "introduction"]);
const words = (s: string) => norm(s).replace(/\./g, "").split(" ").filter((w) => w.length > 2 && !STOP.has(w));

/** A chapter or lesson whose title the message names (whole title, or most of its words). */
function byTitle<T extends { title: string }>(t: string, items: T[]): T | null {
  let best: { item: T; score: number } | null = null;
  const msg = new Set(words(t));
  for (const item of items) {
    const title = norm(item.title).replace(/^(?:unit|chapter|topic|module|lesson)\s*[\d.]+\s*[:.-]?\s*/, "");
    if (title.length >= 4 && t.includes(title)) return item;
    const w = words(title);
    if (!w.length) continue;
    const hits = w.filter((x) => msg.has(x)).length;
    const score = hits / w.length;
    if (hits >= 1 && score >= 0.6 && (!best || score > best.score)) best = { item, score };
  }
  return best?.item ?? null;
}

/** The free-text topic: what follows "on", "about", "covering" (without scope or counting words). */
function detectTopic(raw: string): string {
  const m = /\b(?:on|about|covering|regarding|around)\s+(.+)$/i.exec(raw);
  if (!m) return "";
  return m[1]
    .replace(/\b(?:from|for|in)\s+(?:the\s+)?(?:unit|chapter|lesson|topic|module)\b.*$/i, "")
    .replace(/\b(?:with|of)\s+\d+\s+\w+.*$/i, "")
    .replace(/\b(?:unit|chapter|lesson|topic|module)\s*\d+\b/gi, "")
    .replace(/\b(?:this|the)\s+(?:unit|chapter|lesson|topic|module)\b/gi, "")
    .replace(/[.?!]+$/, "")
    .trim()
    .slice(0, 200);
}

function detectBook(t: string, books: string[]): string | null {
  for (const b of books) {
    const title = norm(b);
    if (title.length >= 6 && t.includes(title)) return b;
    const w = words(b);
    if (w.length >= 2 && w.filter((x) => t.includes(x)).length / w.length >= 0.75) return b;
  }
  return null;
}

function isQuestion(t: string, raw: string): boolean {
  return /\?\s*$/.test(raw) || /^(what|why|how|when|where|which|who|explain|define|describe|is|are|does|do|can|could|should|compare|tell me)\b/.test(t);
}

export function scopeLabel(course: ChatCourse, i: Pick<ChatIntent, "chapterId" | "lessonId" | "bookTitle" | "topic">): string {
  const ch = i.chapterId ? course.chapters.find((c) => c.id === i.chapterId) : null;
  const ls = i.lessonId ? course.lessons.find((l) => l.id === i.lessonId) : null;
  const parts = [ch?.title, ls?.title, i.bookTitle, !ch && !ls && i.topic ? `“${i.topic}”` : null].filter(Boolean);
  return parts.length ? parts.join(" → ") : "the whole course";
}

const clampCount = (tool: ChatTool, n: number | null) => {
  if (n === null || tool === "ask" || tool === "lesson_plan") return n;
  const l = CHAT_LIMITS[tool];
  return Math.min(Math.max(n, l.min), l.max);
};

/**
 * Reads one message. `pending` is what the previous follow-up question was about
 * (its answer fills the gaps); `selected` is the unit or lesson chosen on the map.
 */
export function parseChat(raw: string, course: ChatCourse, opts: { pending?: ChatIntent | null; selected?: ChatScope | null } = {}): ChatParse {
  const text = raw.trim().slice(0, 1000);
  const t = norm(text);
  const pending = opts.pending ?? null;
  // A question about the material ("What is on the IB paper?") stays a question unless it asks for something to be made.
  const detected = detectTool(t);
  const asksToMake = /\b(create|make|generate|build|prepare|write|draft|design|give|set|produce|plan)\b/.test(t);
  const tool = pending?.tool ?? (detected && (asksToMake || !isQuestion(t, text)) ? detected : "ask");

  if (tool === "ask") {
    const intent: ChatIntent = { ...emptyIntent("ask"), question: text, ...scopeFrom(t, text, course, opts.selected ?? null) };
    intent.topic = "";
    return { kind: "run", intent, scopeLabel: scopeLabel(course, intent) };
  }

  const nums = detectNumbers(t);
  const base = pending ?? emptyIntent(tool);
  const intent: ChatIntent = { ...base, tool };
  const scope = scopeFrom(t, text, course, opts.selected ?? null);
  if (scope.chapterId || scope.lessonId || scope.topic) {
    intent.chapterId = scope.chapterId;
    intent.lessonId = scope.lessonId;
    intent.topic = scope.topic;
  }
  intent.bookTitle = scope.bookTitle ?? intent.bookTitle;
  intent.count = clampCount(tool, nums.count ?? intent.count);
  intent.optionCount = nums.optionCount ? Math.min(Math.max(nums.optionCount, 2), 6) : intent.optionCount;
  intent.totalMarks = nums.totalMarks ?? intent.totalMarks;
  intent.minutes = nums.minutes ?? intent.minutes;
  intent.difficulty = detectDifficulty(t) ?? intent.difficulty;

  // A reply to a follow-up may be just numbers: "10", "10, 4", "10 questions and 4".
  if (pending) {
    const bare = bareNumbers(t).filter((n) => n !== nums.count && n !== nums.optionCount && n !== nums.totalMarks && n !== nums.minutes);
    if (intent.count === null && bare.length) intent.count = clampCount(tool, bare.shift()!);
    if (tool === "quiz" && intent.optionCount === null && bare.length) intent.optionCount = Math.min(Math.max(bare.shift()!, 2), 6);
  }

  // Nothing named: the unit or lesson chosen on the map.
  if (!intent.chapterId && !intent.lessonId && !intent.topic && opts.selected && (opts.selected.chapterId || opts.selected.lessonId)) {
    intent.chapterId = opts.selected.chapterId;
    intent.lessonId = opts.selected.lessonId;
  }
  // "this chapter/lesson/unit" with nothing selected still counts as missing.

  const missing: string[] = [];
  if (tool === "quiz") {
    if (intent.count === null) missing.push(intent.optionCount === null ? "how many questions, and how many options each" : "how many questions");
    else if (intent.optionCount === null) missing.push("how many options per question (usually 4)");
  }
  if (tool === "test" && intent.count === null && intent.totalMarks === null) missing.push("how many questions (or the total marks)");
  const hasScope = Boolean(intent.chapterId || intent.lessonId || intent.topic || intent.bookTitle);
  if (!hasScope) missing.push("which unit, lesson or topic");

  if (missing.length) {
    const what = missing.join(", and ");
    return {
      kind: "follow_up",
      intent,
      scopeLabel: scopeLabel(course, intent),
      question: `${TOOL_NAME[tool]}: ${what[0].toUpperCase()}${what.slice(1)}?`,
    };
  }

  // Defaults for what isn't essential.
  if (tool !== "quiz" && tool !== "test" && tool !== "lesson_plan" && intent.count === null) intent.count = CHAT_LIMITS[tool].fallback;
  if (tool === "test" && intent.count === null) intent.count = Math.min(Math.max(Math.round((intent.totalMarks ?? 20) / 8), 2), 10);
  if (tool === "lesson_plan" && intent.minutes === null) intent.minutes = 60;
  if (tool === "lesson_plan") intent.count = 1;
  return { kind: "run", intent, scopeLabel: scopeLabel(course, intent) };
}

function emptyIntent(tool: ChatTool): ChatIntent {
  return { tool, question: "", topic: "", chapterId: null, lessonId: null, bookTitle: null, count: null, optionCount: null, totalMarks: null, minutes: null, difficulty: "mixed" };
}

/** Unit, lesson, textbook and topic named in the message ("this unit" → the map's selection). */
function scopeFrom(t: string, raw: string, course: ChatCourse, selected: ChatScope | null) {
  let chapter = chapterByNumber(t, course);
  let lesson = lessonByNumber(t, course, chapter?.id ?? null);
  if (!lesson) lesson = byTitle(t, course.lessons);
  if (!chapter && !lesson) chapter = byTitle(t, course.chapters);
  if (lesson && !chapter) chapter = course.chapters.find((c) => c.id === lesson!.chapterId) ?? null;
  if (/\bthis (chapter|unit|lesson|topic)\b/.test(t) && selected) {
    chapter = course.chapters.find((c) => c.id === selected.chapterId) ?? chapter;
    lesson = course.lessons.find((l) => l.id === selected.lessonId) ?? (/\bthis lesson\b/.test(t) ? lesson : null);
  }
  const topic = chapter || lesson ? "" : detectTopic(raw);
  return { chapterId: chapter?.id ?? null, lessonId: lesson?.id ?? null, topic, bookTitle: detectBook(t, course.books) };
}
