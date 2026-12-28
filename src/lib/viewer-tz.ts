import "server-only";
import { cookies } from "next/headers";
import { safeTimeZone } from "@/lib/dates";

/** The cookie the browser sets with its own time zone (components/time-zone.tsx). */
export const TZ_COOKIE = "tz";

/** The viewer's time zone for formatting on the server; India until their browser has said. */
export async function viewerTimeZone(): Promise<string> {
  return safeTimeZone((await cookies()).get(TZ_COOKIE)?.value);
}
