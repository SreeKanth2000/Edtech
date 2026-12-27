import type { Level, Subject } from "./content";

/**
 * The topics Brain Arena's content is tagged with, following the common ground of the IGCSE /
 * O Level, AS & A Level and IB Diploma syllabuses for each subject. `levels` says which shelves
 * show the topic.
 */
export type Topic = { id: string; subject: Subject; title: string; levels: Level[] };

const ALL: Level[] = ["igcse", "alevel", "ib"];
const UPPER: Level[] = ["alevel", "ib"];
const ACC: Level[] = ["igcse", "alevel"]; // there's no IB Accounting

export const TOPICS: Topic[] = [
  // Economics
  { id: "econ-basic-problem", subject: "economics", title: "The basic economic problem", levels: ALL },
  { id: "econ-demand-supply", subject: "economics", title: "Demand, supply and the price mechanism", levels: ALL },
  { id: "econ-elasticity", subject: "economics", title: "Elasticity", levels: ALL },
  { id: "econ-market-failure", subject: "economics", title: "Market failure", levels: ALL },
  { id: "econ-intervention", subject: "economics", title: "Government intervention in markets", levels: ALL },
  { id: "econ-firms", subject: "economics", title: "Firms, costs and market structures", levels: ALL },
  { id: "econ-labour", subject: "economics", title: "Labour markets", levels: ALL },
  { id: "econ-money-banking", subject: "economics", title: "Money and banking", levels: ALL },
  { id: "econ-macro-objectives", subject: "economics", title: "Growth, inflation and unemployment", levels: ALL },
  { id: "econ-macro-policy", subject: "economics", title: "Fiscal, monetary and supply-side policy", levels: ALL },
  { id: "econ-trade", subject: "economics", title: "International trade and exchange rates", levels: ALL },
  { id: "econ-development", subject: "economics", title: "Development and inequality", levels: ALL },
  { id: "econ-ad-as", subject: "economics", title: "Aggregate demand and supply", levels: UPPER },
  // Business
  { id: "bus-activity", subject: "business", title: "Business activity and objectives", levels: ALL },
  { id: "bus-organisation", subject: "business", title: "Types of business organisation", levels: ALL },
  { id: "bus-stakeholders", subject: "business", title: "Stakeholders", levels: ALL },
  { id: "bus-hr", subject: "business", title: "People: motivation, leadership and structure", levels: ALL },
  { id: "bus-marketing", subject: "business", title: "Marketing", levels: ALL },
  { id: "bus-operations", subject: "business", title: "Operations management", levels: ALL },
  { id: "bus-finance-sources", subject: "business", title: "Sources of finance and cash flow", levels: ALL },
  { id: "bus-break-even", subject: "business", title: "Costs, revenue and break-even", levels: ALL },
  { id: "bus-accounts", subject: "business", title: "Final accounts and ratios", levels: ALL },
  { id: "bus-external", subject: "business", title: "The external environment", levels: ALL },
  { id: "bus-strategy", subject: "business", title: "Strategy and decision-making", levels: UPPER },
  // Accounting
  { id: "acc-fundamentals", subject: "accounting", title: "Accounting fundamentals", levels: ACC },
  { id: "acc-double-entry", subject: "accounting", title: "Double entry and ledgers", levels: ACC },
  { id: "acc-prime-entry", subject: "accounting", title: "Books of prime entry", levels: ACC },
  { id: "acc-trial-balance", subject: "accounting", title: "Trial balance and errors", levels: ACC },
  { id: "acc-depreciation", subject: "accounting", title: "Depreciation and non-current assets", levels: ACC },
  { id: "acc-adjustments", subject: "accounting", title: "Accruals, prepayments and irrecoverable debts", levels: ACC },
  { id: "acc-bank-rec", subject: "accounting", title: "Bank reconciliation and control accounts", levels: ACC },
  { id: "acc-final-accounts", subject: "accounting", title: "Income statement and statement of financial position", levels: ACC },
  { id: "acc-partnerships-companies", subject: "accounting", title: "Partnerships and limited companies", levels: ACC },
  { id: "acc-ratios", subject: "accounting", title: "Ratio analysis", levels: ACC },
  { id: "acc-costing", subject: "accounting", title: "Costing and budgeting", levels: ACC },
];

/** Exam-skills content (command words, marking) sits in its own topic for each subject. */
export const TOPIC_PREFIX: Record<Subject, string> = { economics: "econ", business: "bus", accounting: "acc" };
for (const s of ["economics", "business", "accounting"] as Subject[]) {
  TOPICS.push({ id: `${TOPIC_PREFIX[s]}-exam-skills`, subject: s, title: "Exam skills", levels: s === "accounting" ? ACC : ALL });
}

export const topicById = new Map(TOPICS.map((t) => [t.id, t]));
export const topicTitle = (id: string) => topicById.get(id)?.title ?? id;
export const topicsFor = (subject: Subject, level?: Level) => TOPICS.filter((t) => t.subject === subject && (!level || t.levels.includes(level)));

/** Words that place outside content (question bank, flashcards) in a topic. First match wins. */
const KEYWORDS: Record<string, string[]> = {
  "econ-elasticity": ["elastic", "ped", "yed", "xed", "pes"],
  "econ-market-failure": ["externalit", "market failure", "public good", "merit", "information failure", "free rider"],
  "econ-intervention": ["maximum price", "minimum price", "subsid", "indirect tax", "price control", "intervention", "regulation"],
  "econ-demand-supply": ["demand", "supply", "equilibrium", "price mechanism", "market"],
  "econ-basic-problem": ["scarcity", "opportunity cost", "factors of production", "production possibilit", "ppc", "economic problem"],
  "econ-firms": ["cost", "revenue", "economies of scale", "monopol", "oligopol", "competition", "firm", "productivity"],
  "econ-labour": ["labour", "wage", "trade union", "employment law"],
  "econ-money-banking": ["money", "bank", "barter"],
  "econ-ad-as": ["aggregate", "multiplier", "circular flow", "output gap"],
  "econ-macro-policy": ["fiscal", "monetary", "supply-side", "interest rate", "budget", "tax"],
  "econ-macro-objectives": ["inflation", "unemployment", "growth", "gdp", "recession", "deflation"],
  "econ-trade": ["trade", "tariff", "quota", "exchange rate", "balance of payments", "current account", "globalisation", "protection"],
  "econ-development": ["development", "poverty", "inequalit", "population", "hdi"],
  "bus-break-even": ["break-even", "break even", "contribution", "margin of safety"],
  "bus-finance-sources": ["finance", "cash flow", "loan", "overdraft", "working capital"],
  "bus-accounts": ["income statement", "financial position", "ratio", "profit", "liquidity"],
  "bus-marketing": ["market", "price", "promotion", "product", "brand", "segment", "research"],
  "bus-hr": ["motivat", "leader", "recruit", "training", "organisation structure", "span of control", "human resource"],
  "bus-operations": ["production", "quality", "stock", "inventory", "lean", "location", "operations"],
  "bus-organisation": ["sole trader", "partnership", "limited", "franchise", "ownership", "cooperative"],
  "bus-stakeholders": ["stakeholder", "shareholder"],
  "bus-external": ["pest", "external", "environment", "ethic", "exchange rate", "interest rate"],
  "bus-strategy": ["swot", "ansoff", "strategy", "investment appraisal", "payback", "decision tree"],
  "bus-activity": ["sector", "objective", "added value", "enterprise", "entrepreneur"],
  "acc-depreciation": ["depreciation", "non-current asset", "disposal"],
  "acc-adjustments": ["accrual", "prepay", "irrecoverable", "bad debt"],
  "acc-bank-rec": ["bank reconciliation", "control account"],
  "acc-trial-balance": ["trial balance", "error", "suspense"],
  "acc-prime-entry": ["journal", "book of prime entry", "cash book", "petty cash", "invoice"],
  "acc-double-entry": ["double entry", "ledger", "debit", "credit"],
  "acc-final-accounts": ["income statement", "financial position", "final accounts", "cost of sales"],
  "acc-partnerships-companies": ["partnership", "limited compan", "share", "dividend"],
  "acc-ratios": ["ratio", "margin", "mark-up", "turnover"],
  "acc-costing": ["cost", "budget", "variance", "overhead"],
  "acc-fundamentals": ["accounting equation", "concept", "capital", "asset", "liabilit"],
};

/** The arena topic for a piece of outside content, from its subject and any topic or text. */
export function matchTopic(subject: Subject, text: string | null | undefined): string {
  const s = (text ?? "").toLowerCase();
  for (const t of TOPICS) if (t.subject === subject && (KEYWORDS[t.id] ?? []).some((k) => s.includes(k))) return t.id;
  return topicsFor(subject)[0].id;
}

/** Programme and subject ids from the catalogue → arena level and subject (null: not an arena subject). */
export function arenaLevel(programmeId: string | null | undefined): Level | null {
  if (programmeId === "igcse" || programmeId === "o-level") return "igcse";
  if (programmeId === "a-level") return "alevel";
  if (programmeId === "ib") return "ib";
  return null;
}
export function arenaSubject(name: string | null | undefined): Subject | null {
  const s = (name ?? "").toLowerCase();
  if (s.includes("account")) return "accounting";
  if (s.includes("business")) return "business";
  if (s.includes("econ")) return "economics";
  return null;
}
