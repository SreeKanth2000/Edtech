"use client";

import { formatDate, formatDateTime } from "@/lib/dates";
import { useTimeZone } from "./time-zone";

/**
 * A date and time in the viewer's own time zone, e.g. "28 Dec 2026, 3:04 pm" (dateOnly: "28 Dec
 * 2026"). Works in server and client components alike.
 */
export function When({ date, dateOnly = false, fallback = "" }: { date: Date | string | number | null | undefined; dateOnly?: boolean; fallback?: string }) {
  const tz = useTimeZone();
  const text = dateOnly ? formatDate(date, tz) : formatDateTime(date, tz);
  if (!text) return <>{fallback}</>;
  const iso = new Date(date as Date | string | number).toISOString();
  return <time dateTime={iso}>{text}</time>;
}
