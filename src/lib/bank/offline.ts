import type { AiSource } from "@/db/schema";
import type { Db } from "@/db";
import type { DraftContent, ToolResult, TestQuestionType } from "@/lib/ai-course";
import type { Passage } from "@/lib/resources/search";
import { choose, findCandidates, type BankItem, type Criteria } from "./select";
import { checkQuizQuestion, cleanExamText } from "@/lib/quiz-check";

/*
 * The course tools without AI. Each builds the same draft shape the AI tools
 * make (so the same editor, publish, quiz builder and PowerPoint export work),
 * but only by finding and arranging what is already in the course's files and
 * the question bank:
 *
 *   ask          matching passages, with file and page
 *   quiz / test  questions from the bank (past papers, MCQ files)
 *   flashcards   "term: definition" lines and definitions in notes and glossaries, plus MCQ reasons
 *   notes        the matching sections of the course's notes, in order
 *   slides       one slide per matching section: its heading and key sentences
 *   lesson_plan  the lesson template, filled with the topic, bank questions and resources
 */

export type OfflineInput = {
  tool: "ask" | "quiz" | "test" | "slides" | "flashcards" | "notes" | "lesson_plan";
  question: string;
  topic: string;
  count: number;
  minutes: number;
  passages: Passage[];
  /** For quiz, test, flashcards and lesson plans. Null when the course isn't linked to a subject. */
  bank: Omit<Criteria, "topic" | "kind" | "count" | "totalMarks" | "marksEach"> | null;
  paper: { name: string; format: string; duration: string; marks: number | null } | null;
  /** Quiz: only questions with exactly this many options. */
  optionCount?: number | null;
};

class Sources {
  readonly list: AiSource[] = [];
  private seen = new Map<string, number>();
  add(s: AiSource): number {
    const key = `${s.resourceId}:${s.page}:${s.quote.slice(0, 80)}`;
    const known = this.seen.get(key);
    if (known !== undefined) return known;
    this.list.push({ ...s, quote: s.quote.slice(0, 600) });
    this.seen.set(key, this.list.length - 1);
    return this.list.length - 1;
  }
  passage(p: Passage, quote: string) {
    return this.add({ resourceId: p.resourceId, title: p.title, page: p.page, pageLabel: p.pageLabel, quote, scope: p.scope, chapter: p.chapter ?? null });
  }
  question(q: BankItem) {
    return this.add({ resourceId: q.source.resourceId, title: q.source.title, page: q.source.page, pageLabel: `page ${q.source.page}, question ${q.number}`, quote: q.prompt.slice(0, 300), scope: "library" });
  }
}

/** Sentences of a passage, tidied (no page furniture, no broken words across lines). */
export function sentences(text: string): string[] {
  return text
    .replace(/-\n(?=[a-z])/g, "")
    // A short line with no full stop is a heading: end it, so it isn't glued to the next sentence.
    .split("\n")
    .map((l, i, all) => {
      const line = l.trim();
      const next = all[i + 1]?.trim() ?? "";
      const heading = /^[A-Z0-9]/.test(line) && line.length <= 70 && line.split(" ").length <= 8 && !/[.!?:;,]$/.test(line) && /^[A-Z]/.test(next);
      return heading ? `${line}.` : l;
    })
    .join("\n")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z("“])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 400 && /[a-z]/.test(s) && !/^(page|figure|fig\.|table|source:)\s/i.test(s));
}

const words = (s: string) => new Set((s.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !STOP.has(w)));
const STOP = new Set("the and for are but not you all any can had her was one our out has his how its may new now see two way who did get let say she too use with that this from they will what when your have more than then them into some been were which their there these those about would could should".split(" "));

/** Sentences ranked by how many query words they share. */
function bestSentences(text: string, query: string, n: number): string[] {
  const q = words(query);
  const ranked = sentences(text).map((s, i) => ({ s, i, score: [...words(s)].filter((w) => q.has(w)).length }));
  const top = ranked.filter((r) => r.score > 0).sort((a, b) => b.score - a.score || a.i - b.i).slice(0, n);
  return (top.length ? top : ranked.slice(0, n)).sort((a, b) => a.i - b.i).map((r) => r.s);
}

/** A short heading-like first line of a passage ("Price elasticity of demand"), if it has one. */
export function headingOf(text: string): string | null {
  for (const raw of text.split("\n").slice(0, 4)) {
    const line = raw.replace(/^\s*(\d+(\.\d+)*|[A-Z]\d?)[.)]?\s+/, "").trim();
    if (line.length >= 4 && line.length <= 70 && !/[.;,:]$/.test(line) && /^[A-Z]/.test(line) && line.split(" ").length <= 10 && !/^(page|chapter \d+$|contents)/i.test(line)) return line;
  }
  return null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Definitions in notes and glossaries: "Term: meaning", "Term – meaning", "X is defined as …", "X refers to …". */
export function definitions(text: string): { term: string; meaning: string }[] {
  const out: { term: string; meaning: string }[] = [];
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^([A-Z][A-Za-z'’() -]{2,48}?)\s*(?::|–|—| - )\s+(.{15,320})$/);
    if (m && m[1].split(" ").length <= 6) out.push({ term: m[1].trim(), meaning: cap(m[2].trim()) });
  }
  for (const s of sentences(text)) {
    const m = s.match(/^(?:An?\s+|The\s+)?([A-Za-z][A-Za-z'’ -]{2,48}?)\s+(?:is defined as|can be defined as|is known as|refers to|means|is (?:a|an|the))\s+(.{12,300})$/);
    if (m && m[1].split(" ").length <= 5 && !/^(it|this|that|there|which|these|they|he|she)$/i.test(m[1].trim())) {
      const verb = s.slice(m[0].indexOf(m[1]) + m[1].length).trim();
      out.push({ term: cap(m[1].trim()), meaning: cap(verb.replace(/^(is defined as|can be defined as|refers to|means)\s+/i, "")) });
    }
  }
  const seen = new Set<string>();
  return out.filter((d) => {
    const k = d.term.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const TEST_TYPE: Record<BankItem["type"], TestQuestionType> = { mcq: "mcq", short: "short_answer", long: "essay", data_response: "data_response" };

async function bankQuestions(db: Db, input: OfflineInput, kind: Criteria["kind"], count: number | null, totalMarks: number | null) {
  if (!input.bank) return [];
  const c: Criteria = { ...input.bank, topic: input.topic, kind, count, totalMarks, marksEach: null };
  let pool = await findCandidates(db, c, [], 200);
  // A topic the bank doesn't tag: fall back to the whole subject (still this course's paper).
  if (!pool.length && input.topic) pool = await findCandidates(db, { ...c, topic: null }, [], 200);
  return choose(pool, c);
}

export async function offlineTool(db: Db, input: OfflineInput): Promise<ToolResult | null> {
  const src = new Sources();
  const topic = input.topic;
  const ps = input.passages;
  let content: DraftContent | null = null;
  let title = "";

  switch (input.tool) {
    case "ask": {
      const answer = ps.slice(0, 5).map((p) => {
        const quote = bestSentences(p.text, input.question, 3).join(" ");
        return { text: quote, sources: [src.passage(p, quote)] };
      }).filter((a) => a.text);
      title = `Ask: ${input.question.slice(0, 80)}`;
      content = {
        tool: "ask",
        question: input.question,
        covered: answer.length > 0,
        note: "Matching passages from the course files (keyword search, no AI). Read them in context before using.",
        answer,
      };
      break;
    }
    case "quiz": {
      // Past-paper MCQs, cleaned of exam furniture (instructions, codes, answer lines); any that
      // still don't read as a short, clear four-option question are left out.
      const picked = (await bankQuestions(db, input, "mcq", input.count * 4, null))
        .filter((q) => q.correct !== null && q.options.length === 4)
        .map((q) => {
          const reason = q.answerStatus === "suggested" ? "Suggested answer: check it before publishing." : cleanExamText(q.explanation ?? "").split("\n")[0] || "Answer from the official mark scheme.";
          return { q, item: { prompt: cleanExamText(q.prompt), options: q.options.map((o) => cleanExamText(o)), correct: q.correct!, explanation: reason } };
        })
        .filter((x) => checkQuizQuestion(x.item).length === 0)
        .slice(0, input.count);
      title = `Quiz: ${topic}`;
      content = {
        tool: "quiz",
        questions: picked.map(({ q, item }) => ({ ...item, difficulty: "medium", sources: [src.question(q)] })),
      };
      break;
    }
    case "test": {
      const qs = await bankQuestions(db, input, input.paper && /multiple|mcq/i.test(input.paper.format) ? "mcq" : "any", null, input.paper?.marks ?? Math.max(input.count * 4, 20));
      title = `Test: ${topic}`;
      content = {
        tool: "test",
        paper: { name: input.paper?.name || "Practice paper", duration: input.paper?.duration ?? "", totalMarks: qs.reduce((s, q) => s + q.marks, 0) },
        questions: qs.map((q, i) => ({
          number: String(i + 1),
          type: TEST_TYPE[q.type],
          prompt: cleanExamText(q.prompt),
          marks: q.marks,
          options: q.type === "mcq" ? q.options.map((o) => cleanExamText(o)) : [],
          correct: q.type === "mcq" ? q.correct : null,
          markScheme: q.type === "mcq" ? cleanExamText(q.explanation ?? "") : q.answer ? cleanExamText(q.answer) : "No answer yet",
          sources: [src.question(q)],
        })),
      };
      break;
    }
    case "flashcards": {
      const cards: { front: string; back: string; sources: number[] }[] = [];
      for (const p of ps) {
        for (const d of definitions(p.text)) {
          if (cards.length >= input.count) break;
          if (cards.some((c) => c.front.toLowerCase() === d.term.toLowerCase())) continue;
          cards.push({ front: d.term, back: d.meaning, sources: [src.passage(p, `${d.term}: ${d.meaning}`)] });
        }
      }
      // Then MCQ reasons from the bank: question on the front, answer and why on the back.
      if (cards.length < input.count) {
        const qs = (await bankQuestions(db, input, "mcq", 60, null)).filter(
          (q) => q.correct !== null && q.answerStatus !== "suggested" && q.explanation && !/^Suggested from/.test(q.explanation),
        );
        for (const q of qs.slice(0, input.count - cards.length)) {
          cards.push({ front: q.prompt, back: `${q.options[q.correct!]}. ${q.explanation}`, sources: [src.question(q)] });
        }
      }
      title = `Flashcards: ${topic}`;
      content = { tool: "flashcards", cards };
      break;
    }
    case "notes": {
      // The matching sections in the order they appear in each file.
      const ordered = [...ps].sort((a, b) => a.title.localeCompare(b.title) || a.page - b.page).slice(0, Math.max(input.count, 3));
      title = `Notes: ${topic}`;
      content = {
        tool: "notes",
        sections: ordered.map((p) => {
          const body = sentences(p.text).slice(0, 8).join(" ");
          return { heading: headingOf(p.text) ?? `${p.title}, ${p.pageLabel}`, body, sources: [src.passage(p, body.slice(0, 300))] };
        }).filter((s) => s.body),
      };
      break;
    }
    case "slides": {
      title = `Slides: ${topic}`;
      content = {
        tool: "slides",
        slides: [
          { title: cap(topic), bullets: ["What we'll cover:", ...ps.slice(0, 4).map((p) => headingOf(p.text) ?? `${p.title}, ${p.pageLabel}`)], notes: "Title slide.", sources: [] },
          ...ps.slice(0, input.count).map((p) => {
            const bullets = bestSentences(p.text, topic, 4).map((s) => (s.length > 170 ? `${s.slice(0, 167).replace(/\s+\S*$/, "")}…` : s));
            return { title: headingOf(p.text) ?? cap(topic), bullets, notes: `From ${p.title}, ${p.pageLabel}.`, sources: [src.passage(p, bullets.join(" ").slice(0, 300))] };
          }),
        ].filter((s) => s.bullets.length > 0),
      };
      break;
    }
    case "lesson_plan": {
      const m = input.minutes;
      const share = (f: number) => Math.max(5, Math.round((m * f) / 5) * 5);
      const [starter, teach, practice, plenary] = [share(0.1), share(0.35), share(0.3), share(0.1)];
      const independent = Math.max(5, m - starter - teach - practice - plenary);
      const mcqs = await bankQuestions(db, input, "mcq", 5, null);
      const written = await bankQuestions(db, input, "written", 3, null);
      const heads = [...new Set(ps.map((p) => headingOf(p.text)).filter((h): h is string => !!h))].slice(0, 3);
      const read = ps.slice(0, 3);
      const refList = (qs: BankItem[]) => qs.map((q) => `${q.source.title}, Q${q.number}`).join("; ");
      title = `Lesson plan: ${topic}`;
      content = {
        tool: "lesson_plan",
        durationMinutes: m,
        objectives: [
          { text: `Explain the key ideas of ${topic}.`, sources: read[0] ? [src.passage(read[0], sentences(read[0].text)[0] ?? read[0].title)] : [] },
          ...heads.map((h) => ({ text: `Describe and apply: ${h}.`, sources: [] as number[] })),
          ...(written.length ? [{ text: `Answer exam-style questions on ${topic}.`, sources: [src.question(written[0])] }] : []),
        ],
        activities: [
          {
            title: "Starter: quick recall",
            minutes: starter,
            description: mcqs.length ? `Display ${Math.min(mcqs.length, 3)} MCQs and take a show of hands: ${refList(mcqs.slice(0, 3))}.` : `Ask students what they already know about ${topic}; note ideas on the board.`,
            sources: mcqs.slice(0, 3).map((q) => src.question(q)),
          },
          {
            title: "Main teaching",
            minutes: teach,
            description: read.length ? `Teach from: ${read.map((p) => `${p.title}, ${p.pageLabel}`).join("; ")}. Check understanding with questions after each part.` : `Teach the key ideas of ${topic}.`,
            sources: read.map((p) => src.passage(p, sentences(p.text)[0] ?? p.title)),
          },
          {
            title: "Guided practice",
            minutes: practice,
            description: written.length ? `Work through together, then mark with the mark scheme: ${refList(written.slice(0, 2))}.` : `Students answer questions on ${topic} in pairs; go through answers.`,
            sources: written.slice(0, 2).map((q) => src.question(q)),
          },
          {
            title: "Independent practice",
            minutes: independent,
            description: mcqs.length > 3 ? `Students answer on their own: ${refList(mcqs.slice(3))}.` : "Students answer a short question on their own.",
            sources: mcqs.slice(3).map((q) => src.question(q)),
          },
          { title: "Plenary", minutes: plenary, description: "Students write one thing they learned and one question they still have.", sources: [] },
        ],
        homework: written.length > 2 ? [{ text: `Answer ${refList(written.slice(2))}.`, sources: [src.question(written[2])] }] : [{ text: `Review the notes on ${topic} and make a summary sheet.`, sources: [] }],
      };
      break;
    }
  }

  if (!content) return null;
  const empty =
    (content.tool === "ask" && !content.covered) ||
    (content.tool === "quiz" && !content.questions.length) ||
    (content.tool === "test" && !content.questions.length) ||
    (content.tool === "flashcards" && !content.cards.length) ||
    (content.tool === "notes" && !content.sections.length) ||
    (content.tool === "slides" && content.slides.length <= 1);
  if (empty) return null;
  return { title, content, sources: src.list };
}
