"use client";

import { createContext, useContext, useEffect } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_TIME_ZONE, safeTimeZone } from "@/lib/dates";

const TimeZoneContext = createContext(DEFAULT_TIME_ZONE);

/** The viewer's time zone for dates in client components (same as the server used). */
export function useTimeZone() {
  return useContext(TimeZoneContext);
}

/**
 * Gives client components the viewer's time zone, and remembers the browser's own time zone in a
 * cookie so the server formats dates in it too. When it differs from what the server used, the
 * page is drawn again once.
 */
export function TimeZoneProvider({ tz, children }: { tz: string; children: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    let mine = "";
    try {
      mine = safeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    } catch {}
    if (!mine || mine === tz) return;
    document.cookie = `tz=${encodeURIComponent(mine)}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }, [tz, router]);
  return <TimeZoneContext.Provider value={tz}>{children}</TimeZoneContext.Provider>;
}
