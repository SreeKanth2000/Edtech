import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), createAdminClient: vi.fn() }));

const objects = new Map<string, { size: number; contentType: string }>();
const deleted: string[] = [];
vi.mock("@/lib/r2", () => ({
  headObject: async (key: string) => objects.get(key) ?? null,
  deleteObject: async (key: string) => void deleted.push(key),
  getObjectBytes: vi.fn(),
  presignDownload: vi.fn(),
}));

const { isR2Key, uploadFolder, verifyUploads } = await import("@/lib/student-uploads");

const student = "11111111-1111-4111-8111-111111111111";
const uploadId = "22222222-2222-4222-8222-222222222222";
const folder = uploadFolder(student, "tests", uploadId);

describe("student uploads in R2", () => {
  it("tells R2 keys apart from older Supabase paths", () => {
    expect(isR2Key(`${folder}/1-page.jpg`)).toBe(true);
    expect(isR2Key(`${student}/tests/${uploadId}/1-page.jpg`)).toBe(false);
  });

  it("accepts files in the student's own folder with an allowed type and size", async () => {
    objects.set(`${folder}/1-page.jpg`, { size: 2000, contentType: "image/jpeg" });
    const r = await verifyUploads(student, "tests", uploadId, [{ name: "page.jpg", key: `${folder}/1-page.jpg` }]);
    expect(r).toEqual({ ok: true, rows: [{ storage_path: `${folder}/1-page.jpg`, file_name: "page.jpg", content_type: "image/jpeg", size_bytes: 2000 }] });
  });

  it("rejects another student's folder, missing objects, wrong types and oversized files", async () => {
    const other = uploadFolder("33333333-3333-4333-8333-333333333333", "tests", uploadId);
    expect((await verifyUploads(student, "tests", uploadId, [{ name: "x", key: `${other}/1-x.jpg` }])).ok).toBe(false);
    expect((await verifyUploads(student, "tests", uploadId, [{ name: "x", key: `${folder}/9-missing.jpg` }])).ok).toBe(false);

    objects.set(`${folder}/2-notes.docx`, { size: 100, contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    expect((await verifyUploads(student, "tests", uploadId, [{ name: "notes.docx", key: `${folder}/2-notes.docx` }])).ok).toBe(false);
    objects.set(`${folder}/3-big.pdf`, { size: 11 * 1024 * 1024, contentType: "application/pdf" });
    expect((await verifyUploads(student, "tests", uploadId, [{ name: "big.pdf", key: `${folder}/3-big.pdf` }])).ok).toBe(false);
    expect(deleted).toEqual([`${folder}/2-notes.docx`, `${folder}/3-big.pdf`]);
  });
});
