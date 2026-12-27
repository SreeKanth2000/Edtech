import { answerText, numericCorrect, type Item } from "./content";

/**
 * Checks an answer to an item. Answers are plain strings so the same check runs in the browser
 * (free play) and on the server (teacher missions, where the answer key never leaves the server):
 *
 *  mcq      the chosen option's text          tf       "true" | "false"
 *  pair     the term chosen for the definition gap      the chosen word
 *  numeric  the number typed                  order    the steps joined with " > "
 *  sort     JSON { [item text]: bucket index }           diagram  "curve|shift|price|quantity"
 *  ledger   "debit|credit"                    scenario "step:choice" (one decision at a time)
 */
export function judge(i: Item, answer: string): { correct: boolean; right: string } {
  const a = (answer ?? "").trim();
  switch (i.type) {
    case "mcq":
      return { correct: a === i.options[i.answer], right: i.options[i.answer] };
    case "tf":
      return { correct: a === String(i.answer), right: i.answer ? "True" : "False" };
    case "pair":
      return { correct: norm(a) === norm(i.term), right: i.term };
    case "gap":
      return { correct: norm(a) === norm(i.answer), right: i.answer };
    case "numeric":
      return { correct: numericCorrect(i.answer, Number(a.replace(/[,\s$%£€]/g, "")), i.tolerance), right: answerText(i) };
    case "order":
      return { correct: a === i.steps.join(" > "), right: i.steps.join(" → ") };
    case "sort": {
      let given: Record<string, number> = {};
      try {
        given = JSON.parse(a);
      } catch {}
      return { correct: i.items.every((x) => given[x.text] === x.bucket), right: answerText(i) };
    }
    case "diagram":
      return { correct: a === [i.curve, i.shift, i.price, i.quantity].join("|"), right: answerText(i) };
    case "ledger":
      return { correct: a === `${i.debit}|${i.credit}`, right: `Debit ${i.debit}, credit ${i.credit}` };
    case "scenario": {
      const [s, c] = a.split(":").map(Number);
      const step = i.steps[s];
      const best = step?.choices.findIndex((x) => x.best) ?? -1;
      return { correct: Boolean(step) && c === best, right: step?.choices[best]?.text ?? "" };
    }
  }
}

/** Case and spacing don't matter for typed words. */
export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9%.]+/g, " ").trim();
