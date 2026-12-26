import type { ChatCourse, ChatTool } from "./intent";

/*
 * Suggestion chips under the course chat: built from this course's units and
 * lessons, favouring what the teacher hasn't made lately, and rotating after
 * each request. Each chip shows a short label and fills the chatbox with a
 * complete request the rules can read without a follow-up.
 */

export type Suggestion = { label: string; text: string; tool: ChatTool };

/** "Unit 3" for a chapter titled "Unit 3: …", else its position. */
function unitRef(title: string, index: number): string {
  const m = /^\s*(unit|chapter|topic|module)\s*(\d+)/i.exec(title);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}` : `Unit ${index + 1}`;
}

/** A chapter title without its "Unit 3:" prefix. */
const bare = (title: string) => title.replace(/^\s*(unit|chapter|topic|module)\s*[\d.]+\s*[:.\-–]?\s*/i, "").trim() || title;
const short = (s: string, n = 34) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function chatSuggestions(course: ChatCourse, recent: ChatTool[], seed: number, max = 6): Suggestion[] {
  const chapters = course.chapters.map((c, i) => ({ ...c, ref: unitRef(c.title, i), name: bare(c.title) }));
  const lessons = course.lessons;
  const pick = <T,>(list: T[], k: number): T | undefined => (list.length ? list[(seed + k) % list.length] : undefined);

  const out: Suggestion[] = [];
  const ch = (k: number) => pick(chapters, k);
  const ls = (k: number) => pick(lessons, k);

  const candidates: (Suggestion | null)[] = [
    ch(0) ? { tool: "quiz", label: `Quiz on ${short(ch(0)!.name)}`, text: `Create a quiz of 10 questions with 4 options on ${ch(0)!.ref}` } : null,
    ls(1) ? { tool: "notes", label: `Notes for ${short(ls(1)!.title)}`, text: `Prepare notes for ${ls(1)!.title}` } : null,
    ch(2) ? { tool: "flashcards", label: `Flashcards for ${short(ch(2)!.name)}`, text: `Generate 15 flashcards for ${ch(2)!.ref}` } : null,
    ls(3) ? { tool: "slides", label: `Slides on ${short(ls(3)!.title)}`, text: `Slides on ${ls(3)!.title}` } : null,
    ch(4) ? { tool: "test", label: `Assessment on ${short(ch(4)!.name)}`, text: `Assessment of 5 questions on ${ch(4)!.ref}` } : null,
    ch(5) ? { tool: "lesson_plan", label: `Lesson plan for ${short(ch(5)!.name)}`, text: `Lesson plan for ${ch(5)!.ref}, 60 minutes` } : null,
    ls(6) ? { tool: "ask", label: `Explain ${short(ls(6)!.title.toLowerCase(), 30)}`, text: `Explain ${ls(6)!.title.toLowerCase()} in simple terms?` } : null,
  ];
  // A course without units yet: requests on the course's own material.
  if (!chapters.length) {
    candidates.push(
      { tool: "flashcards", label: "Flashcards on key terms", text: "Generate 15 flashcards on key terms" },
      { tool: "notes", label: "Notes on the main ideas", text: "Prepare notes on the main ideas of the course" },
      { tool: "ask", label: "What do the resources cover?", text: "What topics do the course resources cover?" },
    );
  }

  // What the teacher hasn't made lately comes first.
  const usedRecently = new Set(recent.slice(0, 3));
  const ranked = candidates.filter((c): c is Suggestion => c !== null).sort((a, b) => Number(usedRecently.has(a.tool)) - Number(usedRecently.has(b.tool)));
  for (const c of ranked) {
    if (out.length >= max) break;
    if (!out.some((o) => o.text === c.text)) out.push(c);
  }
  return out;
}
