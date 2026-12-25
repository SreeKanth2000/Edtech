/*
 * Checks the Paper maker runs before a paper is saved, shared or exported.
 * Pure rules, no AI. Each finding names the question it is about.
 */

export type CheckItem = {
  prompt: string;
  options: string[];
  correct: number | null;
  answer: string | null;
  answerStatus: "official" | "printed" | "suggested" | "none";
  explanation: string | null;
  marks: number;
  type: "mcq" | "short" | "long" | "data_response";
};

export type PaperFormat = { name: string; format: string; marks: number | null; duration: string };

export type Finding = { level: "ok" | "warn" | "info"; text: string; question?: number };

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Figures, tables and extracts a question needs but the bank only has as text. */
const DATA_REF = /\b(fig(?:ure)?\.?\s*\d+(?:\.\d+)?|table\s*\d+(?:\.\d+)?|extract\s*[A-Z\d]+|source\s*[A-Z\d]+|appendix\s*\d+|the (?:data|graph|diagram|chart|table) (?:above|below|shown))\b/i;

/**
 * Evaluates simple arithmetic: numbers, + − × ÷ * / x, brackets and a
 * trailing %. Returns null for anything else (so it never guesses).
 */
export function evaluate(expr: string): number | null {
  const s = expr
    .replace(/[×xX]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(/[$£€₹]/g, "")
    .replace(/\s+/g, "");
  if (!/^[\d.+\-*/()]+$/.test(s) || !/\d/.test(s)) return null;
  let i = 0;
  const peek = () => s[i];
  const num = (): number | null => {
    if (peek() === "(") {
      i++;
      const v = add();
      if (peek() !== ")") return null;
      i++;
      return v;
    }
    if (peek() === "-") {
      i++;
      const v = num();
      return v === null ? null : -v;
    }
    const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  };
  const mul = (): number | null => {
    let v = num();
    while (v !== null && (peek() === "*" || peek() === "/")) {
      const op = s[i++];
      const r = num();
      if (r === null) return null;
      v = op === "*" ? v * r : r === 0 ? null : v / r;
    }
    return v;
  };
  const add = (): number | null => {
    let v = mul();
    while (v !== null && (peek() === "+" || peek() === "-")) {
      const op = s[i++];
      const r = mul();
      if (r === null) return null;
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const v = add();
  return i === s.length ? v : null;
}

/** "(120 − 100) / 100 × 100 = 20%": every worked sum in an answer whose result is wrong. */
export function wrongSums(text: string): string[] {
  const bad: string[] = [];
  const re = /([\d$£€₹(][\d\s.,+\-−–*/×xX÷()$£€₹]*[\d)])\s*=\s*([$£€₹]?\s*-?[\d,]*\.?\d+)\s*(%)?/g;
  for (const m of text.matchAll(re)) {
    const lhs = m[1];
    if (!/[+\-−–*/×xX÷]/.test(lhs.replace(/^-/, ""))) continue; // "= 20" alone isn't a sum
    const got = evaluate(lhs);
    const want = Number(m[2].replace(/[$£€₹,\s]/g, ""));
    if (got === null || !Number.isFinite(want)) continue;
    const tolerance = Math.max(Math.abs(want) * 0.01, 0.01);
    if (Math.abs(got - want) > tolerance) bad.push(`${lhs.trim()} = ${m[2].trim()}${m[3] ?? ""} (it comes to ${Math.round(got * 100) / 100})`);
  }
  return bad;
}

export function checkPaper(items: CheckItem[], opts: { format?: PaperFormat | null; saveAs: "quiz" | "test" | "assessment" }): Finding[] {
  const out: Finding[] = [];
  if (items.length === 0) return [{ level: "info", text: "Add questions to see the checks." }];
  const total = items.reduce((s, q) => s + q.marks, 0);
  const mcqs = items.map((q, i) => ({ q, n: i + 1 })).filter((x) => x.q.type === "mcq");

  // 1. Marks against the real paper.
  const f = opts.format;
  if (f) {
    const mcqPaper = /multiple|mcq/i.test(f.format);
    if (f.marks && total !== f.marks) {
      out.push({ level: opts.saveAs === "quiz" ? "info" : "warn", text: `${f.name} (${f.format}, ${f.duration}) is out of ${f.marks} marks; this has ${total}.` });
    } else if (f.marks) {
      out.push({ level: "ok", text: `${total} marks, the same as the real ${f.name}.` });
    }
    if (mcqPaper && mcqs.length < items.length) out.push({ level: "warn", text: `${f.name} is multiple choice, but ${items.length - mcqs.length} question(s) here are written.` });
    if (!mcqPaper && mcqs.length > 0) out.push({ level: "warn", text: `${f.name} has no multiple choice, but ${mcqs.length} MCQ(s) are included.` });
  } else {
    out.push({ level: "info", text: `${items.length} question${items.length === 1 ? "" : "s"}, ${total} marks. Choose a paper in the filters to compare with its real format.` });
  }

  // 2. Data the question refers to.
  items.forEach((q, i) => {
    const ref = q.prompt.match(DATA_REF);
    if (ref) out.push({ level: "warn", question: i + 1, text: `Question ${i + 1} refers to "${ref[0]}". Check the data is included, or swap it.` });
  });

  // 3. Worked calculations in answers and reasons.
  items.forEach((q, i) => {
    for (const s of wrongSums(`${q.answer ?? ""}\n${q.explanation ?? ""}`)) out.push({ level: "warn", question: i + 1, text: `Question ${i + 1}: the sum ${s} doesn't add up.` });
  });

  // 4. MCQs: four different options, a key, a reason, an even spread.
  for (const { q, n } of mcqs) {
    const distinct = new Set(q.options.map(norm).filter(Boolean));
    if (q.options.length !== 4) out.push({ level: "warn", question: n, text: `Question ${n} has ${q.options.length} options; MCQs should have four.` });
    else if (distinct.size < 4) out.push({ level: "warn", question: n, text: `Question ${n} has two options that say the same thing.` });
    if (q.correct === null) out.push({ level: "warn", question: n, text: `Question ${n} has no correct answer set.` });
    else if (!q.explanation?.trim() || /^Suggested from the course notes/.test(q.explanation)) out.push({ level: "info", question: n, text: `Question ${n} has no reason for its answer. Add one so students learn from it.` });
  }
  if (mcqs.length >= 5) {
    const counts = LETTERS.slice(0, 4).map((_, k) => mcqs.filter((x) => x.q.correct === k).length);
    const max = Math.max(...counts);
    const unused = counts.map((c, k) => (c === 0 ? LETTERS[k] : null)).filter(Boolean);
    if (max / mcqs.length > 0.4 || (mcqs.length >= 8 && unused.length)) {
      out.push({
        level: "warn",
        text: `Correct answers are uneven: ${counts.map((c, k) => `${LETTERS[k]} ${c}`).join(", ")}. Swap a few, or reorder their options.`,
      });
    } else {
      out.push({ level: "ok", text: `Correct answers are spread evenly: ${counts.map((c, k) => `${LETTERS[k]} ${c}`).join(", ")}.` });
    }
  }

  // 5. Answers to check, and missing answers.
  const suggested = items.map((q, i) => (q.answerStatus === "suggested" ? i + 1 : 0)).filter(Boolean);
  if (suggested.length) out.push({ level: "warn", text: `Suggested answers (*) on question${suggested.length === 1 ? "" : "s"} ${suggested.join(", ")}: check them before sharing.` });
  const none = items.map((q, i) => (q.type !== "mcq" && !q.answer?.trim() ? i + 1 : 0)).filter(Boolean);
  if (none.length) out.push({ level: "info", text: `No answer yet for question${none.length === 1 ? "" : "s"} ${none.join(", ")}. Add a mark scheme or write one.` });

  // 6. The same question twice.
  const seen = new Map<string, number>();
  items.forEach((q, i) => {
    const k = norm(q.prompt).slice(0, 160);
    if (seen.has(k)) out.push({ level: "warn", question: i + 1, text: `Question ${i + 1} is the same as question ${seen.get(k)}.` });
    else seen.set(k, i + 1);
  });

  if (!out.some((x) => x.level === "warn")) out.unshift({ level: "ok", text: "No problems found." });
  return out;
}

/** A few 8-word runs from a question, for the copied-wording check. */
export function shingles(prompt: string, size = 8, max = 3): string[] {
  const words = prompt.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length < size) return [];
  const starts = [0, Math.floor((words.length - size) / 2), words.length - size];
  return [...new Set(starts)].slice(0, max).map((s) => words.slice(s, s + size).join(" "));
}
