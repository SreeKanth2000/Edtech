import { hashId, itemProblem, type Body, type Curve, type Difficulty, type Item, type Level, type Move, type Shift } from "../content";
import { topicById } from "../topics";

/**
 * A compact way to write Brain Arena's own content (all original, written for this app).
 * Each line is one item. A leading "1:" or "3:" sets the difficulty (default 2, "Core");
 * text after " // " is the explanation shown on the results screen.
 *
 *  mcq      "Question? | Right answer | Wrong | Wrong | Wrong"   (the first option is right; shuffled when played)
 *  tf       "T: A true statement"  or  "F: A false statement // why it's false"
 *  pairs    "Term = definition"
 *  gaps     "Text with a ___ gap | answer | wrong | wrong"
 *  orders   "chain|process|formula :: Prompt :: first > second > third"
 *  sorts    "Prompt :: Group A ; Group B :: a, b, c :: d, e, f"   (one list per group)
 *  numbers  "Question | answer | unit | tolerance"   (unit and tolerance optional)
 *  diagrams "market | event | curve | left/right | price up/down/same | quantity up/down/same"
 *  ledgers  "transaction | debit account | credit account | amount"
 */
export type Pack = {
  topic: string;
  levels?: Level[];
  mcq?: string[];
  tf?: string[];
  pairs?: string[];
  gaps?: string[];
  orders?: string[];
  sorts?: string[];
  numbers?: string[];
  diagrams?: string[];
  ledgers?: string[];
  /** Extra accounts offered as wrong choices in ledger items. */
  accounts?: string[];
  scenarios?: { d?: Difficulty; title: string; setup: string; steps: { prompt: string; choices: [string, boolean, string][] }[]; explain?: string }[];
};

function head(line: string): { d: Difficulty; body: string; explain?: string } {
  let d: Difficulty = 2;
  let s = line.trim();
  const m = /^([123]):\s*/.exec(s);
  if (m) {
    d = Number(m[1]) as Difficulty;
    s = s.slice(m[0].length);
  }
  const [body, explain] = s.split(" // ");
  return { d, body: body.trim(), explain: explain?.trim() };
}

const parts = (s: string, sep = "|") => s.split(sep).map((p) => p.trim());

export function buildPack(p: Pack): Item[] {
  const topic = topicById.get(p.topic);
  if (!topic) throw new Error(`Unknown topic ${p.topic}`);
  const levels = p.levels ?? topic.levels;
  const out: Item[] = [];
  const add = (d: Difficulty, body: Body, explain?: string) => {
    const item = { ...body, id: `s-${hashId(`${p.topic}|${JSON.stringify(body)}`)}`, subject: topic.subject, levels, topic: topic.id, difficulty: d, explain } as Item;
    const problem = itemProblem(item);
    if (problem) throw new Error(`${p.topic}: ${problem} in ${JSON.stringify(body).slice(0, 120)}`);
    out.push(item);
  };

  for (const line of p.mcq ?? []) {
    const { d, body, explain } = head(line);
    const [q, ...options] = parts(body);
    add(d, { type: "mcq", q, options, answer: 0 }, explain);
  }
  for (const line of p.tf ?? []) {
    const { d, body, explain } = head(line);
    const answer = body.startsWith("T:");
    add(d, { type: "tf", statement: body.slice(2).trim(), answer }, explain);
  }
  for (const line of p.pairs ?? []) {
    const { d, body, explain } = head(line);
    const at = body.indexOf(" = ");
    add(d, { type: "pair", term: body.slice(0, at).trim(), definition: body.slice(at + 3).trim() }, explain);
  }
  for (const line of p.gaps ?? []) {
    const { d, body, explain } = head(line);
    const [text, answer, ...wrong] = parts(body);
    add(d, { type: "gap", text, answer, options: [answer, ...wrong] }, explain);
  }
  for (const line of p.orders ?? []) {
    const { d, body, explain } = head(line);
    const [kind, prompt, steps] = parts(body, "::");
    add(d, { type: "order", prompt, steps: parts(steps, ">"), kind: kind as "chain" | "process" | "formula" }, explain);
  }
  for (const line of p.sorts ?? []) {
    const { d, body, explain } = head(line);
    const [prompt, buckets, ...lists] = parts(body, "::");
    add(
      d,
      { type: "sort", prompt, buckets: parts(buckets, ";"), items: lists.flatMap((l, bucket) => parts(l, ",").map((text) => ({ text, bucket }))) },
      explain,
    );
  }
  for (const line of p.numbers ?? []) {
    const { d, body, explain } = head(line);
    const [q, answer, unit, tol] = parts(body);
    add(d, { type: "numeric", q, answer: Number(answer), unit: unit || undefined, tolerance: tol ? Number(tol) : undefined, working: explain }, explain);
  }
  for (const line of p.diagrams ?? []) {
    const { d, body, explain } = head(line);
    const [market, event, curve, shift, price, quantity] = parts(body);
    add(d, { type: "diagram", market, event, curve: curve as Curve, shift: shift as Shift, price: price as Move, quantity: quantity as Move }, explain);
  }
  const accountPool = new Set(p.accounts ?? []);
  const ledgers = (p.ledgers ?? []).map((line) => {
    const h = head(line);
    const [transaction, debit, credit, amount] = parts(h.body);
    accountPool.add(debit);
    accountPool.add(credit);
    return { ...h, transaction, debit, credit, amount: Number(amount) };
  });
  ledgers.forEach((l, n) => {
    // Four to six accounts: the two right ones plus others from this topic, picked by position (stable).
    const others = [...accountPool].filter((a) => a !== l.debit && a !== l.credit);
    const pick = others.filter((_, k) => (k + n) % 2 === 0).slice(0, 4);
    const accounts = [l.debit, l.credit, ...(pick.length >= 2 ? pick : others.slice(0, 4))].sort();
    add(l.d, { type: "ledger", transaction: l.transaction, debit: l.debit, credit: l.credit, amount: l.amount, accounts }, l.explain);
  });
  for (const s of p.scenarios ?? []) {
    add(
      s.d ?? 2,
      { type: "scenario", title: s.title, setup: s.setup, steps: s.steps.map((st) => ({ prompt: st.prompt, choices: st.choices.map(([text, best, feedback]) => ({ text, best, feedback })) })) },
      s.explain,
    );
  }
  return out;
}
