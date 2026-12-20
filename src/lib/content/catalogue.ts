import igcse from "../../../content/syllabus/cie-igcse-economics-0455.json";
import alevel from "../../../content/syllabus/cie-as-a-level-economics-9708.json";
import ibdp from "../../../content/syllabus/ib-dp-economics.json";

/**
 * The qualifications the public site offers, read from content/syllabus at
 * build time (safe in client components: no Node APIs, no Zod). The files are
 * validated by `npm run content:check` and the tests, so this only reshapes them.
 * Adding a qualification means adding its syllabus file here and in content/.
 */
export type CatalogueEntry = {
  id: string;
  name: string;
  shortName: string;
  boardName: string;
  boardShort: string;
  subjectName: string;
  code: string | null;
  levels: string[];
  syllabusVersion: string;
  summary: string;
  unitCount: number;
  /** Unit titles in syllabus order, without repeats (AS and A Level share some titles). */
  unitTitles: string[];
};

type SyllabusJson = {
  board: { name: string; short_name: string };
  subject: { name: string };
  qualification: {
    id: string;
    name: string;
    short_name: string;
    code: string | null;
    levels: string[];
    syllabus_version: string;
    position: number;
    summary?: string;
  };
  units: { title: string }[];
};

const toEntry = (s: SyllabusJson): CatalogueEntry => ({
  id: s.qualification.id,
  name: s.qualification.name,
  shortName: s.qualification.short_name,
  boardName: s.board.name,
  boardShort: s.board.short_name,
  subjectName: s.subject.name,
  code: s.qualification.code,
  levels: s.qualification.levels,
  syllabusVersion: s.qualification.syllabus_version,
  summary: s.qualification.summary ?? "",
  unitCount: s.units.length,
  unitTitles: [...new Set(s.units.map((u) => u.title))],
});

/** In the order set by each file's qualification.position (IGCSE, AS & A Level, IBDP). */
export const CATALOGUE: CatalogueEntry[] = ([igcse, alevel, ibdp] as SyllabusJson[])
  .slice()
  .sort((a, b) => a.qualification.position - b.qualification.position)
  .map(toEntry);

export const catalogueEntry = (id: string) => CATALOGUE.find((q) => q.id === id);

/** The public subject page for a qualification (the Courses menu's URLs). */
const QUALIFICATION_PAGES: Record<string, string> = {
  "cie-igcse-0455": "/courses/igcse/economics?board=cambridge",
  "cie-al-9708": "/courses/a-level/economics?board=cambridge",
  "ib-dp-econ": "/courses/ib/economics",
};
export const qualificationHref = (id: string) => QUALIFICATION_PAGES[id] ?? "/courses";
