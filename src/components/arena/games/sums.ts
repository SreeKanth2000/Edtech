import { fmt, type Item } from "@/lib/arena/content";
import { between, mcqItem, money, numberOptions, numItem, pick } from "./kit";

/**
 * Generators for the generated-sum games. Each returns one question from a seeded random, with
 * the working shown as the explanation. Numbers are chosen so every answer is exact.
 */
type Rnd = () => number;
const id = (game: string, n: number, rnd: Rnd) => `${game}-${n}-${Math.floor(rnd() * 1e9)}`;
const pct = (n: number) => `${fmt(Math.round(n * 10) / 10)}%`;

// ── Break-even ──
export function breakEven(rnd: Rnd, n: number): Item {
  const contribution = pick(rnd, [2, 4, 5, 8, 10, 12, 15, 20, 25]);
  const units = between(rnd, 4, 40) * 50; // break-even output, a round number
  const fixed = contribution * units;
  const vc = between(rnd, 2, 30);
  const price = vc + contribution;
  const kind = n % 3;
  const iid = id("be", n, rnd);
  const setup = `A firm has fixed costs of ${money(fixed)}, sells at ${money(price)} a unit and has variable costs of ${money(vc)} a unit.`;
  if (kind === 0) {
    return numItem({ id: iid, subject: "business", topic: "bus-break-even", q: `${setup} What is its break-even output?`, answer: units, unit: "units", working: `Contribution per unit = ${money(price)} − ${money(vc)} = ${money(contribution)}. Break-even = ${money(fixed)} ÷ ${money(contribution)} = ${fmt(units)} units.` });
  }
  if (kind === 1) {
    const { options, answer } = numberOptions(rnd, contribution, [1, -1, vc, 2, -2], (v) => money(v));
    return mcqItem({ id: iid, subject: "business", topic: "bus-break-even", q: `${setup} What is the contribution per unit?`, options, answer, explain: `Contribution = price − variable cost = ${money(price)} − ${money(vc)} = ${money(contribution)}.` });
  }
  const sales = units + between(rnd, 1, 12) * 50;
  return numItem({ id: iid, subject: "business", topic: "bus-break-even", q: `${setup} It sells ${fmt(sales)} units. What is its margin of safety?`, answer: sales - units, unit: "units", working: `Break-even = ${money(fixed)} ÷ ${money(contribution)} = ${fmt(units)}. Margin of safety = ${fmt(sales)} − ${fmt(units)} = ${fmt(sales - units)} units.` });
}

// ── Ratios ──
export function ratio(rnd: Rnd, n: number): Item {
  const iid = id("ratio", n, rnd);
  const k = n % 6;
  if (k === 0 || k === 1) {
    const cl = between(rnd, 2, 20) * 1000;
    const r = pick(rnd, [0.8, 1, 1.2, 1.5, 1.6, 2, 2.4, 2.5]);
    const ca = Math.round(cl * r);
    if (k === 0) {
      const { options, answer } = numberOptions(rnd, r, [0.2, -0.2, 0.5, -0.4, 1], (v) => `${fmt(Math.round(v * 100) / 100)} : 1`);
      return mcqItem({ id: iid, subject: "accounting", topic: "acc-ratios", q: `Current assets are ${money(ca)} and current liabilities are ${money(cl)}. What is the current ratio?`, options, answer, explain: `Current ratio = current assets ÷ current liabilities = ${money(ca)} ÷ ${money(cl)} = ${fmt(r)} : 1.` });
    }
    const inv = Math.round(cl * pick(rnd, [0.2, 0.4, 0.5]));
    const acid = Math.round(((ca - inv) / cl) * 100) / 100;
    const { options, answer } = numberOptions(rnd, acid, [0.2, -0.2, 0.3, r - acid], (v) => `${fmt(Math.round(v * 100) / 100)} : 1`);
    return mcqItem({ id: iid, subject: "accounting", topic: "acc-ratios", q: `Current assets are ${money(ca)}, of which inventory is ${money(inv)}. Current liabilities are ${money(cl)}. What is the acid test ratio?`, options, answer, explain: `Acid test = (current assets − inventory) ÷ current liabilities = (${money(ca)} − ${money(inv)}) ÷ ${money(cl)} = ${fmt(acid)} : 1.` });
  }
  const revenue = between(rnd, 4, 40) * 5000;
  if (k === 2) {
    const m = pick(rnd, [20, 25, 30, 35, 40, 45, 50, 60]);
    const gp = (revenue * m) / 100;
    return numItem({ id: iid, subject: "accounting", topic: "acc-ratios", q: `Revenue is ${money(revenue)} and gross profit is ${money(gp)}. What is the gross profit margin?`, answer: m, unit: "%", working: `GPM = gross profit ÷ revenue × 100 = ${money(gp)} ÷ ${money(revenue)} × 100 = ${m}%.` });
  }
  if (k === 3) {
    const m = pick(rnd, [5, 8, 10, 12, 15, 20]);
    const np = (revenue * m) / 100;
    const { options, answer } = numberOptions(rnd, m, [2, -2, 5, 10, -3], (v) => `${fmt(v)}%`);
    return mcqItem({ id: iid, subject: "accounting", topic: "acc-ratios", q: `Revenue is ${money(revenue)} and profit for the year is ${money(np)}. What is the net (profit) margin?`, options, answer, explain: `Net margin = profit ÷ revenue × 100 = ${money(np)} ÷ ${money(revenue)} × 100 = ${m}%.` });
  }
  if (k === 4) {
    const ce = between(rnd, 2, 20) * 50000;
    const m = pick(rnd, [6, 8, 10, 12, 15, 18, 20, 25]);
    const op = (ce * m) / 100;
    return numItem({ id: iid, subject: "accounting", topic: "acc-ratios", q: `Operating profit is ${money(op)} and capital employed is ${money(ce)}. What is the ROCE?`, answer: m, unit: "%", working: `ROCE = operating profit ÷ capital employed × 100 = ${money(op)} ÷ ${money(ce)} × 100 = ${m}%.` });
  }
  const ce = between(rnd, 2, 20) * 50000;
  const g = pick(rnd, [10, 20, 25, 30, 40, 50, 60]);
  const debt = (ce * g) / 100;
  const { options, answer } = numberOptions(rnd, g, [5, -5, 10, -10, 15], (v) => `${fmt(v)}%`);
  return mcqItem({ id: iid, subject: "accounting", topic: "acc-ratios", q: `Non-current liabilities are ${money(debt)} and capital employed is ${money(ce)}. What is the gearing ratio?`, options, answer, explain: `Gearing = non-current liabilities ÷ capital employed × 100 = ${money(debt)} ÷ ${money(ce)} × 100 = ${g}%.${g > 50 ? " Over 50% is usually called highly geared." : ""}` });
}

// ── Depreciation ──
export function depreciation(rnd: Rnd, n: number): Item {
  const iid = id("dep", n, rnd);
  const years = pick(rnd, [3, 4, 5, 8, 10]);
  const annual = between(rnd, 2, 30) * 500;
  const residual = between(rnd, 0, 8) * 500;
  const cost = annual * years + residual;
  const k = n % 3;
  if (k === 0) {
    return numItem({ id: iid, subject: "accounting", topic: "acc-depreciation", q: `A machine costs ${money(cost)}, will last ${years} years and has a residual value of ${money(residual)}. Using straight line, what is the annual depreciation?`, answer: annual, unit: "$", working: `(${money(cost)} − ${money(residual)}) ÷ ${years} = ${money(annual)} a year.` });
  }
  if (k === 1) {
    const after = between(rnd, 1, years - 1);
    const nbv = cost - annual * after;
    const { options, answer } = numberOptions(rnd, nbv, [annual, -annual, residual || 500, 2 * annual], (v) => money(v));
    return mcqItem({ id: iid, subject: "accounting", topic: "acc-depreciation", q: `A van costs ${money(cost)}. Straight line depreciation is ${money(annual)} a year. What is its net book value after ${after} year${after > 1 ? "s" : ""}?`, options, answer, explain: `NBV = cost − accumulated depreciation = ${money(cost)} − ${after} × ${money(annual)} = ${money(nbv)}.` });
  }
  const start = between(rnd, 4, 40) * 1000;
  const r = pick(rnd, [10, 20, 25, 40, 50]);
  const y1 = (start * r) / 100;
  const nbv1 = start - y1;
  const y2 = (nbv1 * r) / 100;
  const nbv2 = nbv1 - y2;
  return numItem({ id: iid, subject: "accounting", topic: "acc-depreciation", q: `Equipment costs ${money(start)} and is depreciated at ${r}% a year using reducing balance. What is its net book value at the end of year 2?`, answer: nbv2, unit: "$", working: `Year 1: ${money(start)} × ${r}% = ${money(y1)}, NBV ${money(nbv1)}. Year 2: ${money(nbv1)} × ${r}% = ${money(y2)}, NBV ${money(nbv2)}.` });
}

// ── Percentages ──
const PCT_TOPIC: Record<string, string> = { economics: "econ-macro-objectives", business: "bus-finance-sources", accounting: "acc-ratios" };
export function percent(subject: string) {
  return (rnd: Rnd, n: number): Item => {
    const iid = id("pct", n, rnd);
    const topic = PCT_TOPIC[subject] ?? "econ-macro-objectives";
    const k = n % 4;
    if (k === 0) {
      const old = between(rnd, 2, 40) * 50;
      const change = pick(rnd, [-50, -40, -25, -20, -10, -5, 5, 10, 15, 20, 25, 40, 50, 60, 75, 100]);
      const now = old + (old * change) / 100;
      const { options, answer } = numberOptions(rnd, change, [5, -5, 10, -10, -2 * change], (v) => `${v > 0 ? "+" : ""}${fmt(v)}%`);
      return mcqItem({ id: iid, subject, topic, q: `A value goes from ${fmt(old)} to ${fmt(now)}. What is the percentage change?`, options, answer, explain: `(${fmt(now)} − ${fmt(old)}) ÷ ${fmt(old)} × 100 = ${change > 0 ? "+" : ""}${change}%.` });
    }
    if (k === 1) {
      const base = between(rnd, 2, 50) * 20;
      const r = pick(rnd, [5, 10, 15, 20, 25, 30, 40]);
      return numItem({ id: iid, subject, topic, q: `A price of $${fmt(base)} rises by ${r}%. What is the new price?`, answer: Math.round(base * (100 + r)) / 100, unit: "$", working: `$${fmt(base)} × ${fmt(1 + r / 100)} = $${fmt(base * (1 + r / 100))}.` });
    }
    if (k === 2) {
      const cost = between(rnd, 2, 40) * 10;
      const m = pick(rnd, [20, 25, 50, 60, 75, 100]);
      const price = cost * (1 + m / 100);
      const margin = Math.round(((price - cost) / price) * 1000) / 10;
      const { options, answer } = numberOptions(rnd, margin, [m - margin, 5, -5, 10], (v) => pct(v));
      return mcqItem({ id: iid, subject, topic, q: `A product costs $${fmt(cost)} and sells for $${fmt(price)}. What is the profit margin (profit as a share of the selling price)?`, options, answer, explain: `Profit = $${fmt(price - cost)}. Margin = ${fmt(price - cost)} ÷ ${fmt(price)} × 100 = ${pct(margin)}. (The mark-up on cost is ${m}%, a different measure.)` });
    }
    const first = pick(rnd, [2, 4, 5, 10, 20]);
    const second = pick(rnd, [2, 4, 5, 10, 20]);
    const total = Math.round(((1 + first / 100) * (1 + second / 100) - 1) * 10000) / 100;
    const { options, answer } = numberOptions(rnd, total, [-(total - first - second), 1, -1, 2], (v) => pct(v));
    return mcqItem({ id: iid, subject, topic, q: `Output grows by ${first}% one year and ${second}% the next. What is the total growth over the two years?`, options, answer, explain: `1.${String(first).padStart(2, "0")} × 1.${String(second).padStart(2, "0")} = ${fmt(1 + total / 100)}, so ${pct(total)}. Percentages compound, so it's not just ${first + second}%.` });
  };
}

// ── Exchange rates ──
// Made-up but realistic rates for each pair, so the sums look like real conversions.
const PAIRS = [
  { home: "UK", cur: "£", abroad: "US", fcur: "$", rates: [1.2, 1.25, 1.3, 1.35, 1.4] },
  { home: "US", cur: "$", abroad: "India", fcur: "₹", rates: [80, 82, 84, 85, 88] },
  { home: "eurozone", cur: "€", abroad: "Japan", fcur: "¥", rates: [140, 150, 155, 160, 165] },
  { home: "US", cur: "$", abroad: "Mexico", fcur: "MX$", rates: [17, 18, 19, 20] },
  { home: "UK", cur: "£", abroad: "eurozone", fcur: "€", rates: [1.1, 1.15, 1.2] },
];
const EFFECTS = [
  { q: "appreciates", right: "Its exports become more expensive abroad", wrong: ["Its exports become cheaper abroad", "Its imports become more expensive", "Inflation rises because imports cost more"], explain: "A stronger currency means foreigners need more of their money to buy it, so exports cost them more; imports get cheaper. Remember SPICED: Strong Pound, Imports Cheaper, Exports Dearer." },
  { q: "appreciates", right: "Its imports become cheaper", wrong: ["Its imports become more expensive", "Its exports become cheaper abroad", "Demand for its exports rises"], explain: "Each unit of the currency now buys more foreign currency, so imports cost less at home." },
  { q: "depreciates", right: "Its exports become cheaper abroad", wrong: ["Its exports become more expensive abroad", "Its imports become cheaper", "Imported inflation falls"], explain: "A weaker currency makes exports cheaper for foreign buyers, which can raise export demand. Imports become dearer, which can push up inflation (WIDEC: Weak, Imports Dearer, Exports Cheaper)." },
  { q: "depreciates", right: "Imported inflation is likely to rise", wrong: ["Imported inflation is likely to fall", "Its imports become cheaper", "Its exports become dearer abroad"], explain: "Imports, including raw materials, cost more in the home currency, which raises firms' costs and prices." },
];
export function exchange(rnd: Rnd, n: number): Item {
  const iid = id("fx", n, rnd);
  const pr = pick(rnd, PAIRS);
  if (n % 2 === 0) {
    const rate = pick(rnd, pr.rates);
    const amount = between(rnd, 1, 40) * 20;
    return numItem({ id: iid, subject: "economics", topic: "econ-trade", q: `The exchange rate is ${pr.cur}1 = ${pr.fcur}${fmt(rate)}. How much in ${pr.abroad === "eurozone" ? "euros" : `${pr.abroad} currency`} (${pr.fcur}) do you get for ${pr.cur}${fmt(amount)}?`, answer: Math.round(amount * rate * 100) / 100, unit: pr.fcur, working: `${pr.cur}${fmt(amount)} × ${fmt(rate)} = ${pr.fcur}${fmt(amount * rate)}.` });
  }
  const e = pick(rnd, EFFECTS);
  const options = [e.right, ...e.wrong];
  const order = options.map((o, i) => ({ o, i, r: rnd() })).sort((a, b) => a.r - b.r);
  return mcqItem({ id: iid, subject: "economics", topic: "econ-trade", q: `The ${pr.home}'s currency ${e.q}. Which of these is most likely?`, options: order.map((x) => x.o), answer: order.findIndex((x) => x.i === 0), explain: e.explain });
}
