/** The types in a course's Tests/Assessments section. All share one builder, one grading flow. */
export const ASSESSMENT_KINDS = ["quiz", "test", "assessment"] as const;
export type AssessmentKind = (typeof ASSESSMENT_KINDS)[number];

export const ASSESSMENT_KIND_LABEL: Record<AssessmentKind, string> = { quiz: "Quiz", test: "Test", assessment: "Assessment" };

export const isAssessmentKind = (k: unknown): k is AssessmentKind => (ASSESSMENT_KINDS as readonly unknown[]).includes(k);

export const defaultAssessmentTitle = (kind: AssessmentKind) =>
  kind === "test" ? "Section test" : kind === "assessment" ? "Assessment" : "Practice quiz";

/** Label for a stored kind, falling back to "Quiz" for anything unexpected. */
export const kindLabel = (k: string) => (isAssessmentKind(k) ? ASSESSMENT_KIND_LABEL[k] : "Quiz");
