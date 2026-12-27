import "server-only";
import type { Db } from "@/db";

/**
 * Teacher-posted games (missions). Built out in the missions step; until then nothing is waiting.
 */
export async function openMissionCount(_db: Db, _studentId: string): Promise<number> {
  return 0;
}
