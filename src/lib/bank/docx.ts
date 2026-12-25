import { strToU8, zipSync } from "fflate";

/*
 * A small Word (.docx) writer for the Paper maker: headings, numbered
 * questions with marks, A–D options, answer lines, and an optional answers
 * section and references. Built in the browser, no server or package needed.
 */

export type DocxQuestion = {
  prompt: string;
  marks: number;
  options: string[];
  correct: number | null;
  answer: string | null;
  explanation: string | null;
  suggested: boolean;
  reference: string | null;
  written: boolean;
};

export type DocxPaper = {
  title: string;
  subtitle: string;
  questions: DocxQuestion[];
  showReferences: boolean;
  includeAnswers: boolean;
};

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Characters Word refuses in XML.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

type Run = { text: string; bold?: boolean; italic?: boolean; size?: number; color?: string };

function runXml(r: Run): string {
  const props = [r.bold ? "<w:b/>" : "", r.italic ? "<w:i/>" : "", r.color ? `<w:color w:val="${r.color}"/>` : "", r.size ? `<w:sz w:val="${r.size}"/>` : ""].join("");
  // Line breaks inside a run.
  const parts = r.text.split("\n").map((p) => `<w:t xml:space="preserve">${esc(p)}</w:t>`);
  return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}${parts.join("<w:br/>")}</w:r>`;
}

function para(runs: Run[] | string, opts: { style?: string; align?: "right" | "center"; indent?: number; after?: number; keepNext?: boolean; tabRight?: boolean } = {}): string {
  const rs = typeof runs === "string" ? [{ text: runs }] : runs;
  const ppr = [
    opts.style ? `<w:pStyle w:val="${opts.style}"/>` : "",
    opts.keepNext ? "<w:keepNext/>" : "",
    opts.tabRight ? `<w:tabs><w:tab w:val="right" w:pos="9020"/></w:tabs>` : "",
    `<w:spacing w:after="${opts.after ?? 120}"/>`,
    opts.indent ? `<w:ind w:left="${opts.indent}"/>` : "",
    opts.align ? `<w:jc w:val="${opts.align}"/>` : "",
  ].join("");
  return `<w:p><w:pPr>${ppr}</w:pPr>${rs.map(runXml).join("")}</w:p>`;
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function paperDocx(paper: DocxPaper): Uint8Array {
  const body: string[] = [];
  const total = paper.questions.reduce((s, q) => s + q.marks, 0);
  body.push(para([{ text: paper.title, bold: true, size: 36 }], { style: "Title", after: 80 }));
  body.push(para([{ text: `${paper.subtitle}${paper.subtitle ? " · " : ""}${paper.questions.length} questions · ${total} marks`, color: "555555" }], { after: 240 }));
  body.push(para([{ text: "Answer all questions. The marks for each question are shown in brackets [ ].", italic: true }], { after: 240 }));

  paper.questions.forEach((q, i) => {
    body.push(
      para([{ text: `${i + 1}\t`, bold: true }, { text: q.prompt }, { text: `\t[${q.marks}]`, bold: true }], { keepNext: true, tabRight: true, after: q.options.length ? 80 : 120 }),
    );
    q.options.forEach((o, k) => body.push(para([{ text: `${LETTERS[k]}\t`, bold: true }, { text: o }], { indent: 567, after: 40 })));
    if (q.written) {
      // Answer lines, about one per mark (at least two, at most twelve).
      const lines = Math.min(Math.max(q.marks, 2), 12);
      for (let l = 0; l < lines; l++) body.push(para([{ text: "_".repeat(86), color: "999999" }], { after: 40 }));
    }
    if (paper.showReferences && q.reference) body.push(para([{ text: `Source: ${q.reference}`, italic: true, size: 18, color: "777777" }], { after: 200 }));
    else body.push(para("", { after: 120 }));
  });

  if (paper.includeAnswers) {
    body.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
    body.push(para([{ text: "Answers and mark scheme", bold: true, size: 30 }], { style: "Heading1", after: 200 }));
    paper.questions.forEach((q, i) => {
      const key =
        q.options.length && q.correct !== null
          ? `${LETTERS[q.correct]}${q.suggested ? " *" : ""}`
          : q.answer?.trim() || "No answer yet";
      body.push(para([{ text: `${i + 1}\t`, bold: true }, { text: key }], { keepNext: !!q.explanation, after: q.explanation ? 40 : 160 }));
      if (q.explanation) body.push(para([{ text: q.explanation, italic: true, color: "555555" }], { indent: 567, after: 160 }));
    });
    if (paper.questions.some((q) => q.suggested)) {
      body.push(para([{ text: "* Suggested answer: check it before use. It will be replaced when the official mark scheme is added.", italic: true, size: 18 }], { after: 120 }));
    }
  }

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>
</w:styles>`;

  return zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    "word/_rels/document.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    "word/document.xml": strToU8(document),
    "word/styles.xml": strToU8(styles),
  });
}

/** A safe file name: letters, digits, spaces, dashes; always .docx. */
export function docxFileName(name: string): string {
  const base = name.replace(/\.docx$/i, "").replace(/[^\p{L}\p{N} _.()–-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return `${base || "Paper"}.docx`;
}
