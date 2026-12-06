import { CATALOGUE } from "@/lib/content/catalogue";

/**
 * The subjects section and the solar system show one row / planet per
 * qualification. Names, levels and blurbs come from content/syllabus; only the
 * look (colour and paper glyph) lives here, keyed by qualification id.
 */
const LOOK: Record<string, { color: string; glyph: string }> = {
  "cie-igcse-0455": { color: "#2f80ff", glyph: "0455" },
  "cie-al-9708": { color: "#3dd6a3", glyph: "9708" },
  "ib-dp-econ": { color: "#ff6b5e", glyph: "IB" },
};
const FALLBACK = { color: "#ffc83d", glyph: "Ec" };

export const SUBJECTS = CATALOGUE.map((q) => ({
  name: q.shortName,
  slug: q.id,
  ...(LOOK[q.id] ?? FALLBACK),
  body: q.summary,
  chips: [q.boardName, q.levels.join(" and ")],
  units: q.unitTitles,
  unitCount: q.unitCount,
  version: q.syllabusVersion,
}));
