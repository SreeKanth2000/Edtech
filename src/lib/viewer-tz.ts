import "server-only";
import { DEFAULT_TIME_ZONE } from "@/lib/dates";

/**
 * The time zone every date and time is shown in: India (IST) for everyone, students, teachers and
 * admins alike, so a time always reads the same on every screen whatever a browser reports.
 */
export async function viewerTimeZone(): Promise<string> {
  return DEFAULT_TIME_ZONE;
}
