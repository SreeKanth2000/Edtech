import { describe, expect, it } from "vitest";
import { DOUBT_FILE_TYPES, doubtFileType, safeFileName } from "@/lib/doubt-files";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("doubtFileType", () => {
  it("keeps a type the browser reports", () => {
    expect(doubtFileType({ name: "graph.png", type: "image/png" })).toBe("image/png");
    expect(doubtFileType({ name: "notes.pdf", type: "application/pdf" })).toBe("application/pdf");
  });

  it("falls back to the extension when the browser reports nothing", () => {
    expect(doubtFileType({ name: "Essay.DOCX", type: "" })).toBe(DOCX);
    expect(doubtFileType({ name: "essay.docx", type: "application/octet-stream" })).toBe(DOCX);
  });

  it("doesn't turn disallowed files into allowed ones", () => {
    expect(DOUBT_FILE_TYPES[doubtFileType({ name: "virus.exe", type: "" })]).toBeUndefined();
    expect(DOUBT_FILE_TYPES[doubtFileType({ name: "old.doc", type: "application/msword" })]).toBeUndefined();
    expect(DOUBT_FILE_TYPES[doubtFileType({ name: "fake.docx", type: "text/html" })]).toBeUndefined();
  });
});

describe("safeFileName", () => {
  it("removes characters that are unsafe in storage paths", () => {
    const name = safeFileName("../My Graph (1).png");
    expect(name).not.toMatch(/[\/]/);
    expect(name).toContain("My-Graph-1.png");
    expect(safeFileName("a/b\\c.pdf")).toBe("abc.pdf");
    expect(safeFileName("???")).toBe("file");
  });
});
