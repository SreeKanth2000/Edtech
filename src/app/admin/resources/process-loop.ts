import { processResource } from "./actions";

/**
 * Calls processResource until the file is done. Each call handles a few
 * seconds of pages, so long textbooks never hit the host's request time limit.
 */
export async function runProcessing(
  id: string,
  onProgress: (pagesDone: number, pagesTotal: number | null) => void,
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (let i = 0; i < 2000; i++) {
    const res = await processResource(id);
    if (!res.ok) return res;
    onProgress(res.pagesDone, res.pagesTotal);
    if (res.done) return { ok: true };
  }
  return { ok: false, error: "Processing is taking too long. Use Continue to resume." };
}
