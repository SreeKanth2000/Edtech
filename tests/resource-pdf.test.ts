import { describe, expect, it } from "vitest";
import { extractText, getDocumentProxy } from "unpdf";
import { chunkPage, cleanPageText } from "@/lib/resources/chunk";

/** A minimal valid PDF with one line of text per page. */
function makePdf(pages: string[]): Uint8Array {
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((text, i) => {
    const pageId = pageIds[i];
    const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = body.length;
    body += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) body += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(body);
}

describe("PDF text extraction (as used by processResource)", () => {
  it("reads text one page at a time with the right page numbers", async () => {
    const pdf = await getDocumentProxy(makePdf(["Scarcity means limited resources.", "Opportunity cost is the next best alternative."]));
    expect(pdf.numPages).toBe(2);

    const byPage: Record<number, string[]> = {};
    for (let n = 1; n <= pdf.numPages; n++) {
      const { text } = await extractText(pdf, { pages: [n] });
      byPage[n] = chunkPage(cleanPageText(text[0] ?? ""));
    }
    expect(byPage[1].join(" ")).toContain("Scarcity means limited resources.");
    expect(byPage[2].join(" ")).toContain("Opportunity cost");
    expect(byPage[1].join(" ")).not.toContain("Opportunity");
  });
});
