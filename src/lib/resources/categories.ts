import type { COURSE_RESOURCE_CATEGORIES } from "@/db/schema";

export type ResourceCategory = (typeof COURSE_RESOURCE_CATEGORIES)[number];

/** Labels and chip colours for resource types (shared by upload form, table and search). */
export const CATEGORY: Record<ResourceCategory, { label: string; cls: string }> = {
  textbook: { label: "Textbook", cls: "bg-brand/10 text-brand-strong" },
  study_guide: { label: "Study guide", cls: "bg-mint/25 text-ink" },
  revision: { label: "Revision", cls: "bg-accent/40 text-ink" },
  workbook: { label: "Workbook", cls: "bg-coral/15 text-ink" },
  exam_practice: { label: "Exam practice", cls: "bg-coral/25 text-ink" },
  answers: { label: "Answers", cls: "bg-line text-ink" },
  other: { label: "Other", cls: "bg-line text-muted" },
};

export const CATEGORY_ORDER = Object.keys(CATEGORY) as ResourceCategory[];
export const isCategory = (v: unknown): v is ResourceCategory => typeof v === "string" && v in CATEGORY;
