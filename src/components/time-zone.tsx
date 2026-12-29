"use client";

import { createContext, useContext } from "react";
import { DEFAULT_TIME_ZONE } from "@/lib/dates";

const TimeZoneContext = createContext(DEFAULT_TIME_ZONE);

/** The time zone for dates in client components: India (IST), the same as the server uses. */
export function useTimeZone() {
  return useContext(TimeZoneContext);
}

/** Gives client components the time zone pages are shown in (always IST; see viewer-tz.ts). */
export function TimeZoneProvider({ tz, children }: { tz: string; children: React.ReactNode }) {
  return <TimeZoneContext.Provider value={tz}>{children}</TimeZoneContext.Provider>;
}
