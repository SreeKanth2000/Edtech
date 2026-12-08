/** Files a student may attach to a doubt (checked in the browser, on the server and by the storage bucket). */
export const DOUBT_FILE_TYPES: Record<string, string> = {
  "image/jpeg": "Image",
  "image/png": "Image",
  "image/webp": "Image",
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
};
export const DOUBT_FILE_ACCEPT = Object.keys(DOUBT_FILE_TYPES).join(",");
export const DOUBT_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const DOUBT_FILE_MAX_COUNT = 3;

/** A storage-safe version of a file name. */
export function safeFileName(name: string) {
  return (
    name
      .normalize("NFKD")
      .replace(/[^\w.\- ]+/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 100) || "file"
  );
}

export type AttachmentLink = { id: string; name: string; kind: string; url: string | null };

const BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/** The file's type, falling back to its extension when the browser doesn't report one (common for .docx). */
export function doubtFileType(file: { name: string; type: string }) {
  if (DOUBT_FILE_TYPES[file.type]) return file.type;
  if (file.type && file.type !== "application/octet-stream") return file.type;
  return BY_EXTENSION[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? file.type;
}
