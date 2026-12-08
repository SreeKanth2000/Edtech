import { doubtFileType, safeFileName } from "@/lib/doubt-files";

/** Photos or PDFs of handwritten test answers. */
export const ANSWER_FILE_TYPES: Record<string, string> = {
  "image/jpeg": "Photo",
  "image/png": "Photo",
  "image/webp": "Photo",
  "application/pdf": "PDF",
};
export const ANSWER_FILE_ACCEPT = Object.keys(ANSWER_FILE_TYPES).join(",");
export const ANSWER_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const ANSWER_FILE_MAX_COUNT = 6;

/** The file's type, using its extension when the browser doesn't report one. */
export const answerFileType = doubtFileType;
export { safeFileName };
