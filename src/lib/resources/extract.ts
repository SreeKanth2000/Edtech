import { strFromU8, unzipSync } from "fflate";
import { cleanPageText } from "./chunk";

/*
 * Turns an uploaded course resource into numbered "pages" of plain text, so
 * every AI answer can cite a document and a page:
 *   PDF  – one page per PDF page (read in batches by the caller, see unpdf)
 *   PPTX – one page per slide, with its speaker notes
 *   DOCX – sections of about SECTION_CHARS, starting at headings where possible
 *   TXT  – sections of about SECTION_CHARS at paragraph breaks
 */

export type ResourceKind = "pdf" | "docx" | "pptx" | "txt";

export const KIND_BY_TYPE: Record<string, ResourceKind> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/plain": "txt",
};

/** What a "page" is called for each kind, in citations ("slide 4"). */
export const PAGE_LABEL: Record<ResourceKind, string> = { pdf: "page", pptx: "slide", docx: "section", txt: "section" };
export const pageLabel = (kind: string, page: number) => `${PAGE_LABEL[kind as ResourceKind] ?? "page"} ${page}`;

export const SECTION_CHARS = 3000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()],
  );
}

/** The text of each <w:p> or <a:p> paragraph in an Office XML part. */
function paragraphs(xml: string, ns: "w" | "a"): { text: string; heading: boolean }[] {
  const out: { text: string; heading: boolean }[] = [];
  const paraRe = new RegExp(`<${ns}:p[ >][\\s\\S]*?</${ns}:p>`, "g");
  const runRe = new RegExp(`<${ns}:t(?: [^>]*)?>([\\s\\S]*?)</${ns}:t>|<${ns}:tab/>|<${ns}:br/>`, "g");
  for (const p of xml.match(paraRe) ?? []) {
    let text = "";
    for (const m of p.matchAll(runRe)) text += m[1] !== undefined ? decodeXml(m[1]) : m[0].includes("tab") ? "\t" : "\n";
    const heading = ns === "w" && /<w:pStyle w:val="(Heading|Title)/i.test(p);
    if (text.trim()) out.push({ text: text.trim(), heading });
  }
  return out;
}

/** Groups paragraphs into sections near `size`, starting a new one at a heading once the current is substantial. */
export function sections(paras: { text: string; heading?: boolean }[], size = SECTION_CHARS): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of paras) {
    const breakHere = cur && ((p.heading && cur.length > size / 4) || cur.length + p.text.length > size);
    if (breakHere) {
      out.push(cur);
      cur = "";
    }
    cur += (cur ? "\n\n" : "") + p.text;
  }
  if (cur) out.push(cur);
  return out.map(cleanPageText).filter(Boolean);
}

function unzip(bytes: Uint8Array, want: (name: string) => boolean) {
  try {
    return unzipSync(bytes, { filter: (f) => want(f.name) });
  } catch {
    throw new ExtractError("Couldn't open this file. It may be damaged or password-protected.");
  }
}

export class ExtractError extends Error {}

export function docxPages(bytes: Uint8Array): string[] {
  const files = unzip(bytes, (n) => n === "word/document.xml");
  const xml = files["word/document.xml"];
  if (!xml) throw new ExtractError("This doesn't look like a Word document (.docx).");
  return sections(paragraphs(strFromU8(xml), "w"));
}

export function pptxPages(bytes: Uint8Array): string[] {
  const files = unzip(bytes, (n) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(n));
  const num = (n: string) => Number(n.match(/(\d+)\.xml$/)![1]);
  const slides = Object.keys(files)
    .filter((n) => n.startsWith("ppt/slides/"))
    .sort((a, b) => num(a) - num(b));
  if (slides.length === 0) throw new ExtractError("This doesn't look like a PowerPoint file (.pptx).");
  // Notes files aren't numbered like slides in every deck, but usually are; use them when they line up.
  return slides.map((name) => {
    const body = paragraphs(strFromU8(files[name]), "a").map((p) => p.text).join("\n");
    const notesXml = files[`ppt/notesSlides/notesSlide${num(name)}.xml`];
    const notes = notesXml
      ? paragraphs(strFromU8(notesXml), "a")
          .map((p) => p.text)
          .filter((t) => !/^\d+$/.test(t)) // the slide-number placeholder
          .join("\n")
      : "";
    return cleanPageText(notes ? `${body}\n\nSpeaker notes: ${notes}` : body);
  });
}

export function txtPages(bytes: Uint8Array): string[] {
  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  return sections(text.split(/\n\s*\n/).map((t) => ({ text: t.trim() })).filter((p) => p.text));
}
