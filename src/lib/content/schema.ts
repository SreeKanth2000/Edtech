import { z } from "zod";

/**
 * Shapes of the reviewed content files in content/ (docs/requirements.pdf,
 * "Project folders and files"). The import script, the tests and the public
 * site all read content through these, so a malformed file fails loudly.
 */

const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase-words-with-dashes");
const code = z.string().regex(/^[A-Za-z0-9]+([.-][A-Za-z0-9]+)*$/, "use letters, digits, dots or dashes");
const review = z.enum(["draft", "review", "approved", "retired"]);

export const conceptSchema = z.object({
  id: slug,
  name: z.string().min(1),
  summary: z.string().default(""),
});
export const conceptsFileSchema = z.array(conceptSchema);

const outcomeSchema = z.object({
  code,
  statement: z.string().min(1),
  levels: z.array(z.string()).default([]),
  concept: slug.optional(),
});

const topicSchema = z.object({
  code,
  title: z.string().min(1),
  outcomes: z.array(outcomeSchema).default([]),
});

const unitSchema = z.object({
  code,
  title: z.string().min(1),
  levels: z.array(z.string()).default([]),
  topics: z.array(topicSchema).default([]),
});

export const syllabusFileSchema = z.object({
  board: z.object({ id: slug, name: z.string().min(1), short_name: z.string().min(1), position: z.number().int().default(0) }),
  subject: z.object({ id: slug, name: z.string().min(1), position: z.number().int().default(0) }),
  qualification: z.object({
    id: slug,
    name: z.string().min(1),
    short_name: z.string().min(1),
    code: z.string().nullable().default(null),
    levels: z.array(z.string()).default([]),
    syllabus_version: z.string().min(1),
    status: review.default("draft"),
    position: z.number().int().default(0),
    /** One or two sentences for the public site. */
    summary: z.string().default(""),
  }),
  units: z.array(unitSchema),
});

/** Question files follow the format in the technical plan ("boards" are qualification ids, "outcome" a concept id). */
export const questionSchema = z
  .object({
    id: slug,
    boards: z.array(slug).min(1),
    outcome: slug,
    type: z.enum(["mcq", "calculation", "short", "extended", "data_response", "diagram"]),
    level: z.array(z.string()).default([]),
    stem: z.string().min(1),
    options: z.array(z.object({ id: z.string().min(1), label: z.string().min(1) })).optional(),
    answer: z.string().min(1),
    marks: z.number().int().positive(),
    markscheme: z.string().default(""),
    explanation: z.string().default(""),
    source: z.string().default("original"),
    review_state: review.optional(),
    reviewed_by: z.string().nullable().default(null),
    syllabus_version: z.record(z.string(), z.string()).default({}),
  })
  .superRefine((q, ctx) => {
    if (q.type === "mcq") {
      if (!q.options || q.options.length < 2) {
        ctx.addIssue({ code: "custom", message: "an mcq needs at least two options", path: ["options"] });
      } else if (!q.options.some((o) => o.id === q.answer)) {
        ctx.addIssue({ code: "custom", message: "the answer must be one of the option ids", path: ["answer"] });
      }
    }
  });
export const questionsFileSchema = z.array(questionSchema);

export const diagramSchema = z.object({
  id: slug,
  boards: z.array(slug).min(1),
  outcome: slug,
  title: z.string().min(1),
  level: z.array(z.string()).default([]),
  task: z.record(z.string(), z.unknown()),
  answer: z.record(z.string(), z.unknown()),
  review_state: review.optional(),
  reviewed_by: z.string().nullable().default(null),
});
export const diagramsFileSchema = z.array(diagramSchema);

export type Concept = z.infer<typeof conceptSchema>;
export type SyllabusFile = z.infer<typeof syllabusFileSchema>;
export type Question = z.infer<typeof questionSchema>;
export type Diagram = z.infer<typeof diagramSchema>;

/**
 * A question or diagram is "approved" once a reviewer has signed it off.
 * Either set review_state, or fill reviewed_by (which implies approved).
 */
export function reviewStateOf(item: { review_state?: z.infer<typeof review>; reviewed_by: string | null }) {
  return item.review_state ?? (item.reviewed_by ? "approved" : "draft");
}
